"""Photo and scan replies end with a line that says where the scan really happened."""
import os
import tempfile
import unittest

_TMP = tempfile.mkdtemp()
os.environ.update({
    "WHATSAPP_VERIFY_TOKEN": "test-verify",
    "WHATSAPP_APP_SECRET": "test-secret",
    "WHATSAPP_ACCESS_TOKEN": "test-access",
    "WHATSAPP_PHONE_NUMBER_ID": "111",
    "VERDE_LLAMA_TOKEN": "test-llama",
    "WHATSAPP_MODE_FILE": os.path.join(_TMP, "mode"),
    "WHATSAPP_ALLOWED_NUMBERS": "",
})
import whatsapp_webhook as w  # noqa: E402

SURE = {"label": "batteries", "confidence": 0.94, "steps": ["Take it to a collection point"]}
UNSURE = {"label": "batteries", "confidence": 0.3, "uncertain": True}


class PhotoFooter(unittest.TestCase):
    def test_photo_sent_to_the_pi_says_the_pi_classifier_scanned_it(self):
        self.assertTrue(w.photo_reply(SURE).endswith(w.PHOTO_FOOTER))
        self.assertIn("Raspberry Pi", w.PHOTO_FOOTER)

    def test_unsure_photo_also_gets_the_line(self):
        self.assertTrue(w.photo_reply(UNSURE).endswith(w.PHOTO_FOOTER))

    def test_app_scan_is_not_claimed_by_the_pi(self):
        text = w.photo_reply(SURE, w.HANDOFF_SCAN_FOOTER)
        self.assertTrue(text.endswith(w.HANDOFF_SCAN_FOOTER))
        self.assertNotIn("classifier, running on a Raspberry Pi", text)
        self.assertIn("on your phone", w.HANDOFF_SCAN_FOOTER)


if __name__ == "__main__":
    unittest.main()
