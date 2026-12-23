"""
SCRUM-31: when a WhatsApp message reaches the Pi, the Pi answers it itself. An old "phone" mode left in the mode file
(from before the cloud switchboard) must not send the question to a phone that is not there.
Run from the Pi folder:  python -m unittest test_pi_answers_itself -v
"""
import os
import tempfile
import unittest
from unittest import mock

_TMP = tempfile.mkdtemp()
_MODE = os.path.join(_TMP, "mode")
with open(_MODE, "w", encoding="utf-8") as f:
    f.write("phone")          # what the old app left behind
os.environ.update({
    "WHATSAPP_VERIFY_TOKEN": "test-verify",
    "WHATSAPP_APP_SECRET": "test-secret",
    "WHATSAPP_ACCESS_TOKEN": "test-access",
    "WHATSAPP_PHONE_NUMBER_ID": "111",
    "VERDE_LLAMA_TOKEN": "test-llama",
    "WHATSAPP_MODE_FILE": _MODE,
    "WHATSAPP_ALLOWED_NUMBERS": "",
})
import whatsapp_webhook as wh  # noqa: E402


class PiAnswersItself(unittest.TestCase):
    def setUp(self):
        # Whichever test file loaded the handler first, put it in the state a real Pi is in now:
        # legacy relay off, and the old "phone" still remembered in memory and in the mode file.
        for patch in (mock.patch.object(wh, "LEGACY_PHONE_RELAY", False), mock.patch.object(wh, "_mode", "phone")):
            patch.start()
            self.addCleanup(patch.stop)

    def test_an_old_phone_mode_is_ignored(self):
        self.assertEqual(wh.get_mode(), "pi")

    def test_the_question_goes_to_the_pi_llama_not_the_phone(self):
        with mock.patch.object(wh, "ask_llama", return_value="Rinse it.\n\nLlama") as llama, \
                mock.patch.object(wh, "ask_phone") as phone:
            out = wh.answer_text("Where do glass jars go?")
        llama.assert_called_once()
        phone.assert_not_called()
        self.assertIn("Rinse it.", out)
        self.assertNotIn("Phone mode is on", out)


if __name__ == "__main__":
    unittest.main()
