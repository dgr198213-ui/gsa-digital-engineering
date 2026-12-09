from gsa.core.config import Settings


def test_settings_can_be_overridden_for_tests() -> None:
    settings = Settings(app_env="test", app_name="GSA Test")

    assert settings.app_env == "test"
    assert settings.app_name == "GSA Test"
    assert settings.app_port == 8000
