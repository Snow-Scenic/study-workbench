"""真实雨课堂适配层的离线契约测试；不访问课程平台。"""
from threading import Event
from types import SimpleNamespace

from yuketang_adapter import RealYukeCore, is_finished, normalize_progress
from yuketang_core import validate_params
from yuketang_native import NativeYuketangHeartbeat


AUTH = {
    "classroom_id": "123456",
    "sign": "sign",
    "university_id": "3185",
    "csrf_token": "csrf",
    "session_id": "session",
}


class FakeResponse:
    status_code = 200

    def __init__(self, payload):
        self.payload = payload

    def json(self):
        return self.payload


class FakeSession:
    def __init__(self):
        self.requests = []

    def get(self, url, **kwargs):
        self.requests.append((url, kwargs))
        return FakeResponse({"success": True})


class FakeHeartbeat:
    def __init__(self, cookies):
        self.cookies = cookies
        self.session = FakeSession()
        self.base_url = "https://changjiang.yuketang.cn"
        self.heartbeat_url = self.base_url + "/video-log/heartbeat/"
        self.progress_url = self.base_url + "/video-log/get_video_watch_progress/"
        self.headers = {"Origin": self.base_url, "xtbz": "ykt"}
        self.video_params = {}
        self.classroom_info_called = False

    def set_video_params(self, user_id, course_id, video_id, sku_id, classroom_id,
                         cc_id, duration, csrf_token, university_id, uv_id):
        self.video_params = {
            "user_id": user_id, "course_id": course_id, "video_id": video_id,
            "sku_id": sku_id, "classroom_id": classroom_id, "cc_id": cc_id,
            "duration": duration, "csrf_token": csrf_token,
            "university_id": university_id, "uv_id": uv_id,
        }

    def send_heartbeat(self, data):
        return {"success": True}

    def get_video_progress(self):
        return {"code": 0, "data": {"video-1": {"rate": 0.4, "last_point": 12}}}

    def get_classroom_info(self, classroom_id):
        self.classroom_info_called = True
        return {"success": True}


def make_core():
    core = object.__new__(RealYukeCore)
    core.params = {}
    core.upstream = SimpleNamespace(YuketangHeartbeat=FakeHeartbeat)
    return core


def test_real_core_uses_embedded_client_without_external_source():
    core = RealYukeCore(validate_params(AUTH))
    assert core.upstream.YuketangHeartbeat is NativeYuketangHeartbeat


def test_njau_profile_updates_origin_cookie_and_optional_endpoint():
    params = validate_params({**AUTH, "platform_host": "njauyjs.yuketang.cn"})
    hb = make_core()._base_heartbeat(params)

    assert hb.base_url == "https://njauyjs.yuketang.cn"
    assert hb.headers["Origin"] == "https://njauyjs.yuketang.cn"
    assert hb.headers["xtbz"] == hb.cookies["xtbz"] == "ykt"
    assert hb.course_xtbz_fallback == "cloud"
    assert hb.get_classroom_info("123456") is None
    assert hb.classroom_info_called is False


def test_leaf_zero_university_id_falls_back_to_configured_value():
    params = validate_params({**AUTH, "platform_host": "njauyjs.yuketang.cn"})
    hb = make_core()._progress_heartbeat(params, "123456", "video-1", None,
                                          lambda *args, **kwargs: None,
                                          lambda *args, **kwargs: None)
    hb.set_video_params("user", "course", "video-1", "sku", "123456", "cc",
                        120, "", "0", "0")

    assert hb.video_params["university_id"] == "3185"
    assert hb.video_params["uv_id"] == "3185"
    assert hb.headers["Referer"].startswith("https://njauyjs.yuketang.cn/")


def test_progress_normalizes_legacy_and_wrapped_responses():
    assert normalize_progress(
        {"code": 0, "data": {"video-1": {"rate": 0.25, "last_point": 30}}},
        "video-1", 120) == {"rate": 0.25, "last_point": 30.0, "duration": 120.0,
                            "completed": False, "rate_from_position": False,
                            "resume_point": None}
    assert normalize_progress(
        {"success": True, "data": {"progress": {"progress": 75,
                                                  "last_position": "90"}}},
        "video-1", 120) == {"rate": 0.75, "last_point": 90.0, "duration": 120.0,
                            "completed": False, "rate_from_position": False,
                            "resume_point": None}


def test_completed_flag_is_surfaced():
    info = normalize_progress(
        {"code": 0, "data": {"video-1": {"rate": 0.98, "last_point": 118,
                                        "completed": 1}}}, "video-1", 120)
    assert info["completed"] is True
    assert is_finished(info) is True


def test_position_only_progress_is_not_coverage():
    """位置到了片尾不等于已看完：严格模式不得用 last_point 推覆盖率。"""
    payload = {"code": 0, "data": {"video-1": {"last_point": 647,
                                              "video_length": 647}}}
    loose = normalize_progress(payload, "video-1", 647)
    assert loose["rate"] == 1.0 and loose["rate_from_position"] is True
    assert is_finished(loose) is False

    strict = normalize_progress(payload, "video-1", 647,
                                allow_position_fallback=False)
    assert strict is None
    assert is_finished(strict) is False


def test_finished_needs_threshold_or_completed_flag():
    assert is_finished({"rate": 0.89, "completed": False}) is False
    assert is_finished({"rate": 0.9, "completed": False}) is True
    assert is_finished(None) is False


class StubHeartbeat:
    """execute() 用的最小 worker 桩：只回答平台进度。"""

    def __init__(self, info, smart_ok=True):
        self.video_params = {"duration": 100}
        self._info = info
        self._smart_ok = smart_ok
        self.beat_stats = {"sent": 0, "transport": 0, "rejected": 0}

    def auto_configure_from_ids(self, classroom_id, leaf_id, sign=None):
        return True

    def get_current_progress_info(self):
        return dict(self._info) if self._info is not None else None

    def smart_watch_video(self, speed=1.5, interval=5):
        return self._smart_ok


class StubCore(RealYukeCore):
    def __init__(self, params, info, smart_ok=True):
        super().__init__(params)
        self._stub = StubHeartbeat(info, smart_ok)

    def _progress_heartbeat(self, *args, **kwargs):
        return self._stub


def run_video(info, smart_ok=True, extra=None):
    params = validate_params({**AUTH, "auto_richtext": False,
                              "max_workers": 1, **(extra or {})})
    core = StubCore(params, info, smart_ok)
    emitted = []

    def emit_task(task_id, status=None, pct=None, detail=None, **kw):
        emitted.append({"id": task_id, "status": status, "pct": pct,
                        "detail": detail, "absolute": kw.get("absolute", False)})

    core.execute(params, [{"id": "video-1", "kind": "video", "name": "v1",
                           "chapter": "c"}],
                 emit_task=emit_task, emit_log=lambda *a, **k: None,
                 stop_event=Event())
    return emitted


def last_status(emitted):
    return [e for e in emitted if e["status"]][-1]


def test_watch_without_platform_accounting_is_failure_not_completion():
    """心跳发完但平台仍 0% —— 必须是失败，不能再标完成。"""
    emitted = run_video({"rate": 0.0, "completed": False, "last_point": 0,
                         "duration": 100, "rate_from_position": False},
                        smart_ok=True)
    final = last_status(emitted)
    assert final["status"] == "failed"
    assert "平台未确认" in final["detail"]


def test_watch_confirmed_by_platform_is_completed():
    emitted = run_video({"rate": 0.96, "completed": False, "last_point": 96,
                         "duration": 100, "rate_from_position": False},
                        extra={"skip_completed": False})
    final = last_status(emitted)
    assert final["status"] == "completed"


def test_completed_video_is_skipped_before_watching():
    emitted = run_video({"rate": 1.0, "completed": True, "last_point": 100,
                         "duration": 100, "rate_from_position": False},
                        extra={"skip_completed": True})
    assert any(e["status"] == "skipped" for e in emitted)
    assert last_status(emitted)["status"] == "skipped"


def test_partial_progress_is_not_skipped():
    emitted = run_video({"rate": 0.06, "completed": False, "last_point": 647,
                         "duration": 647, "rate_from_position": False},
                        extra={"skip_completed": True})
    assert not any(e["status"] == "skipped" for e in emitted)


def test_progress_heartbeat_uses_normalized_result():
    params = validate_params(AUTH)
    hb = make_core()._progress_heartbeat(params, "123456", "video-1", None,
                                          lambda *args, **kwargs: None,
                                          lambda *args, **kwargs: None)
    hb.video_params = {"video_id": "video-1", "duration": 120}
    hb.get_video_progress = lambda: {"success": True, "data": {
        "video_watch_progress": {"rate": "0.5", "last_point": "60"}}}

    assert hb.get_current_progress_info() == {
        "rate": 0.5, "last_point": 60.0, "duration": 120.0,
        "completed": False, "rate_from_position": False, "resume_point": None}
