from typing import Annotated, Literal

from pydantic import (
    BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator,
    model_validator,
)
from .scene_schema import validate_scene

Python = Literal["python"]
ProjectLanguage = Literal["python", "c", "cpp", "java", "javascript"]
Difficulty = Literal["beginner", "intermediate", "advanced"]
AlgorithmStatus = Literal["published", "hidden"]
ExecutionStatus = Literal["success", "error", "timeout", "stopped", "limited", "cancelled", "limit"]
Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=64)]
ShortName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
SourceCode = Annotated[str, StringConstraints(max_length=65_536)]
TestInput = Annotated[str, StringConstraints(max_length=65_536)]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Register(Payload):
    username: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=3, max_length=32, pattern=r"^[\w.-]+$")
    ]
    email: EmailStr
    password: Password
    confirm_password: Password
    accept_terms: Literal[True]

    @model_validator(mode="after")
    def verify_confirmation(self):
        if self.password != self.confirm_password:
            raise ValueError("两次密码不一致")
        return self


class Login(Payload):
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    remember: bool = False


class PasswordChange(Payload):
    current_password: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    new_password: Password
    confirm_password: Password

    @model_validator(mode="after")
    def verify_confirmation(self):
        if self.new_password != self.confirm_password:
            raise ValueError("两次密码不一致")
        return self


class ProfileUpdate(Payload):
    nickname: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    avatar: str | None = Field(default=None, max_length=260_000)

    @field_validator("avatar")
    @classmethod
    def verify_avatar(cls, value):
        from base64 import b64decode
        from binascii import Error
        from urllib.parse import urlsplit

        if value is None:
            return None
        if value.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")):
            try:
                content = b64decode(value.split(",", 1)[1], validate=True)
                if 0 < len(content) <= 190_000:
                    return value
            except Error:
                pass
        elif len(value) <= 2_000:
            try:
                url = urlsplit(value)
                if url.scheme == "https" and url.hostname and not url.username and not url.password:
                    return value
            except ValueError:
                pass
        raise ValueError("头像需为 HTTPS 图片链接，或 190 KB 以内的 PNG、JPEG、WebP 图片")


class SettingsPayload(Payload):
    theme: Literal["light", "dark", "system"] = "light"
    editor_font_size: int = Field(default=14, ge=10, le=30)
    playback_speed: Literal[0.25, 0.5, 1, 1.5, 2, 4] = 1
    auto_save: bool = True
    auto_scroll: bool = True
    reduced_motion: bool = False
    show_explanation: bool = True
    default_view: str = Field(default="auto", min_length=1, max_length=40, pattern=r"^[a-z][a-z_-]*$")
    show_tips: bool = True


class ProjectPayload(Payload):
    name: ShortName = "未命名项目"
    description: str = Field(default="", max_length=2_000)
    language: ProjectLanguage = "python"
    source_code: SourceCode = ""
    test_input: TestInput = ""
    visualization_config: dict = Field(default_factory=dict, max_length=24)
    is_favorite: bool = False

    @field_validator("visualization_config")
    @classmethod
    def limit_config(cls, value):
        import json

        if len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) > 16_384:
            raise ValueError("可视化配置超过 16 KB")
        if "sceneSchema" in value:
            validate_scene(value["sceneSchema"])
        if "problem" in value and (not isinstance(value["problem"], str) or len(value["problem"]) > 500):
            raise ValueError("问题描述需要为 500 字以内的文字。")
        return value


class HistoryPayload(Payload):
    project_id: int | None = Field(default=None, gt=0)
    source_snapshot: SourceCode
    input_snapshot: TestInput = ""
    stdout: str = Field(default="", max_length=65_536)
    trace_data: dict | list
    trace_version: str | int = Field(default="1")
    execution_status: ExecutionStatus
    error_type: str | None = Field(default=None, max_length=80)
    error_message: str | None = Field(default=None, max_length=4_096)
    error_line: int | None = Field(default=None, ge=1)
    step_count: int = Field(ge=0, le=50_000)

    @field_validator("trace_version")
    @classmethod
    def limit_version(cls, value):
        if not 1 <= len(str(value)) <= 30:
            raise ValueError("轨迹协议版本应为 1 至 30 个字符")
        return str(value)


class CategoryPayload(Payload):
    id: Slug
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=70)]
    description: str = Field(default="", max_length=2_000)
    sort_order: int = Field(default=0, ge=-999, le=999)


class AlgorithmPayload(Payload):
    id: Slug
    category_id: Slug
    name: ShortName
    description: str = Field(min_length=1, max_length=4_000)
    scenario: str = Field(default="", max_length=4_000)
    difficulty: Difficulty
    language: Python = "python"
    source_code: Annotated[SourceCode, StringConstraints(min_length=1)]
    default_input: TestInput = ""
    time_complexity: str = Field(min_length=1, max_length=200)
    space_complexity: str = Field(min_length=1, max_length=200)
    explanation: str = Field(default="", max_length=5_000)
    steps: list[Annotated[str, StringConstraints(min_length=1, max_length=500)]] = Field(default_factory=list, max_length=30)
    visualization_type: str = Field(default="auto", min_length=1, max_length=40)
    status: AlgorithmStatus = "published"


class StatusChange(Payload):
    status: Literal["active", "disabled"]

