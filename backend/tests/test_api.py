from datetime import timedelta
from pathlib import Path
import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from app.database import now
from app.main import create_app
from app.manage import initialize
from app.models import SessionToken, User
from app.security import digest

JSON_HEADERS = {"X-Code-Alive": "1", "Origin": "http://127.0.0.1:5173"}
PASSWORD = "Course-Lab-717!"
CODE = "name = input()\nprint(name)"


@pytest.fixture(scope="module")
def database(tmp_path_factory):
    path = tmp_path_factory.mktemp("code_alive") / "api.sqlite3"
    initialize(path)
    return path


@pytest.fixture
def client(database):
    with TestClient(create_app(database), headers=JSON_HEADERS, raise_server_exceptions=False) as client:
        yield client


def signup(client, user, **overrides):
    data = {
        "username": user, "email": f"{user}@example.com",
        "password": PASSWORD, "confirm_password": PASSWORD, "accept_terms": True,
    }
    return client.post("/api/auth/register", json={**data, **overrides})


def login(client, user, **overrides):
    return client.post("/api/auth/login", json={"identifier": user, "password": PASSWORD, **overrides})


def project(client, name="列表实验"):
    response = client.post("/api/projects", json={"name": name, "source_code": CODE, "test_input": "world"})
    assert response.status_code == 201, response.text
    return response.json()


def test_scene_config_roundtrip_and_owner_validation(client):
    assert signup(client, "scene-owner").status_code == 201
    config = json.loads(
        (Path(__file__).resolve().parents[2] / "examples/custom-scenes/round-robin.scene.json").read_text(encoding="utf-8")
    )
    payload = {"name": "任务场景", "source_code": CODE, "visualization_config": {"view": "custom", "sceneSchema": config}}
    saved = client.post("/api/projects", json=payload)
    assert saved.status_code == 201, saved.text
    project_id = saved.json()["id"]
    exported = client.get(f"/api/projects/{project_id}/export").json()
    assert exported["project"]["visualization_config"]["sceneSchema"] == config
    assert client.post("/api/projects/import", json=exported).status_code == 201
    for bad in ({**config, "version": 2}, {**config, "script": "console.log(1)"},
                {**config, "components": [config["components"][0]] * 2},
                {**config, "components": [{**config["components"][0], "layout": "bars"}]}):
        reply = client.put(f"/api/projects/{project_id}", json={"visualization_config": {"view": "custom", "sceneSchema": bad}})
        assert reply.status_code == 422, reply.text
    assert client.get(f"/api/projects/{project_id}").json()["visualization_config"]["sceneSchema"] == config
    assert client.post("/api/auth/logout", json={}).status_code == 204
    assert signup(client, "other-scene-owner").status_code == 201
    assert client.get(f"/api/projects/{project_id}").status_code == 404


def test_registration_validation_and_duplicate(client):
    assert signup(client, "validation", email="wrong").status_code == 422
    assert signup(client, "validation", confirm_password="Incorrect-2026!").status_code == 422
    success = signup(client, "validation")
    assert success.status_code == 201, success.text
    assert "HttpOnly" in success.headers["set-cookie"]
    assert "password_hash" not in success.json()
    assert signup(client, "validation", email="different@example.com").status_code == 409
    assert signup(client, "different", email="validation@example.com").status_code == 409
    with client.app.state.sessions() as db:
        assert db.scalar(select(User).where(User.username == "validation")).password_hash.startswith("$argon2id$")


def test_login_logout_expiration_and_permissions(client):
    assert client.get("/api/projects").status_code == 401
    assert signup(client, "session-user").status_code == 201
    wrong = login(client, "session-user", password="wrong")
    missing = login(client, "does-not-exist", password="wrong")
    assert wrong.status_code == missing.status_code == 401
    assert wrong.json()["detail"] == missing.json()["detail"]
    response = login(client, "session-user@example.com", remember=True)
    assert response.status_code == 200
    assert "Max-Age" in response.headers["set-cookie"]
    assert client.get("/api/admin/statistics").status_code == 403
    assert client.post("/api/auth/logout", json={}).status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert login(client, "session-user").status_code == 200
    token = client.cookies.get("code_alive_session")
    with client.app.state.sessions.begin() as db:
        db.get(SessionToken, digest(token)).expires_at = now() - timedelta(seconds=1)
    assert client.get("/api/auth/me").status_code == 401


def test_login_frequency_limit(client):
    client.app.state.login_limiter.max_attempts = 2
    for _ in range(2):
        assert login(client, "missing").status_code == 401
    limited = login(client, "missing")
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) > 0


def test_project_crud_filters_duplicate_restore_import(client):
    assert signup(client, "crud-user").status_code == 201
    created = project(client)
    pid = created["id"]
    assert created["test_input"] == "world"
    changed = client.put(f"/api/projects/{pid}", json={"test_input": "修改", "is_favorite": True})
    assert changed.json()["test_input"] == "修改"
    assert [r["id"] for r in client.get("/api/projects", params={"favorite":True,"q":"列表"}).json()["items"]] == [pid]
    exported = client.get(f"/api/projects/{pid}/export").json()
    assert client.post("/api/projects/import", json=exported).status_code == 201
    duplicate = client.post(f"/api/projects/{pid}/duplicate", json={})
    assert duplicate.status_code == 201
    assert duplicate.json()["name"].endswith("副本")
    assert client.request("DELETE", f"/api/projects/{pid}", json={}).status_code == 204
    assert client.get(f"/api/projects/{pid}").status_code == 404
    assert client.get("/api/projects?deleted=true").json()["items"][0]["id"] == pid
    assert client.post(f"/api/projects/{pid}/restore", json={}).json()["deleted_at"] is None
    assert client.get(f"/api/projects/{pid}").json()["test_input"] == "修改"


def test_restart_persistence_history_and_ownership(client, database):
    assert signup(client, "history-user").status_code == 201
    pid = project(client, "运行时快照")["id"]
    payload = {
        "project_id": pid, "source_snapshot": CODE, "input_snapshot":"world", "stdout":"world\n",
        "trace_data": {"version":1,"events": [],"status":"success","stdout":"world\n"},
        "trace_version": 1, "execution_status": "success", "step_count": 0,
    }
    result = client.post("/api/history", json=payload)
    assert result.status_code == 201, result.text
    rid = result.json()["id"]
    assert client.put(f"/api/projects/{pid}", json={"source_code":"print(42)"}).status_code == 200
    with TestClient(create_app(database), headers=JSON_HEADERS) as restarted:
        assert login(restarted, "history-user").status_code == 200
        assert restarted.get(f"/api/projects/{pid}").json()["source_code"] == "print(42)"
        assert restarted.get("/api/history", params={"project_id":pid,"status":"success"}).json()["total"] == 1
        assert restarted.get(f"/api/history/{rid}").json()["source_snapshot"] == CODE
        assert restarted.get(f"/api/history/{rid}/export").json()["trace_data"] == payload["trace_data"]
        restored = restarted.post(f"/api/history/{rid}/restore", json={})
        assert restored.status_code == 201 and restored.json()["source_code"] == CODE
        assert signup(restarted, "outsider-user").status_code == 201
        for route in (f"/api/projects/{pid}", f"/api/history/{rid}"):
            assert restarted.get(route).status_code == 404
            assert restarted.request("DELETE",route,json={}).status_code == 404
        assert restarted.put(f"/api/projects/{pid}",json={"source_code":"changed"}).status_code == 404
        assert restarted.post("/api/history",json=payload).status_code == 404


def test_preferences_favorites_and_admin_catalog(client):
    assert signup(client,"ordinary-course").status_code == 201
    assert client.put("/api/settings",json={"theme":"dark","editor_font_size":19}).json()["editor_font_size"] == 19
    assert client.get("/api/settings").json()["theme"] == "dark"
    assert client.post("/api/algorithms/binary-search/favorite",json={}).status_code == 204
    assert client.get("/api/favorites").json()["total"] == 1
    assert client.request("DELETE","/api/algorithms/binary-search/favorite",json={}).status_code == 204
    assert client.get("/api/algorithms").json()["total"] == 35
    assert client.get("/api/admin/users").status_code == 403
    with client.app.state.sessions.begin() as db:
        db.scalar(select(User).where(User.username=="ordinary-course")).role = "admin"
    assert client.get("/api/admin/statistics").json()["algorithm_count"] == 35
    category = {"id":"api-tests","name":"独立测试分类"}
    assert client.post("/api/admin/categories",json=category).status_code == 201
    assert client.put("/api/admin/categories/api-tests",json={**category,"sort_order":9}).status_code == 200
    assert client.request("DELETE","/api/admin/categories/api-tests",json={}).status_code == 204
    seed = client.get("/api/algorithms/bubble-sort").json()
    for extra in ["is_favorite", "created_at", "updated_at"]:
        seed.pop(extra)
    algorithm = {**seed, "id":"test-sort", "name":"真实公开案例"}
    assert client.post("/api/admin/algorithms",json=algorithm).status_code == 201
    assert client.put("/api/admin/algorithms/test-sort",json={**algorithm,"name":"改名案例"}).status_code == 200
    assert client.get("/api/algorithms/test-sort").json()["name"] == "改名案例"
    assert client.request("DELETE","/api/admin/algorithms/test-sort",json={}).status_code == 204
    assert client.get("/api/algorithms/test-sort").status_code == 404


def test_profile_password_and_export(client):
    assert signup(client, "profile-user").status_code == 201
    project(client, "导出实验")
    response = client.put("/api/profile", json={"nickname":"课程用户","avatar":None})
    assert response.status_code == 200
    assert response.json()["nickname"] == "课程用户"
    assert response.json()["project_count"] == 1
    assert client.get("/api/profile/export").json()["projects"][0]["name"] == "导出实验"
    changed = {"current_password":PASSWORD,"new_password":"Changed-909!","confirm_password":"Changed-909!"}
    assert client.put("/api/auth/password",json=changed).status_code == 204
    assert login(client,"profile-user").status_code == 401
    assert login(client,"profile-user",password="Changed-909!").status_code == 200


def test_csrf_large_body_and_database_error(client):
    assert client.post("/api/auth/logout",json={},headers={"Origin":"https://outside.invalid"}).status_code == 403
    assert client.post("/api/auth/login",content=b"0",headers={"Content-Length":str(12*1024*1024)}).status_code == 413
    isolated = client.app.state.sessions
    try:
        from sqlalchemy.exc import OperationalError
        from unittest.mock import Mock
        broken = Mock(side_effect=OperationalError(None,None,RuntimeError("故障注入")))
        client.app.state.sessions = broken
        error = client.get("/api/health")
        assert error.status_code == 503
        assert "故障注入" not in error.text
    finally:
        client.app.state.sessions = isolated

