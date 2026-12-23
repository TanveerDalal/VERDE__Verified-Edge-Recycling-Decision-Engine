"""
Keeps the Pi and the Cloudflare switchboard saying the same thing (SCRUM-31).
Both read Switchboard/tests/shared-questions.json: the switchboard's tests check its TypeScript copy of the facts and safety
check against it, and this test checks the Pi's own code against it. If you change a fact or a safety word on the Pi,
regenerate that file (it is made from this code) and update Switchboard/src/ to match.
Run from the Pi folder:  python -m unittest test_shared_questions -v
"""
import json
import os
import tempfile
import unittest

os.environ.update({
    "WHATSAPP_VERIFY_TOKEN": "test-verify",
    "WHATSAPP_APP_SECRET": "test-secret",
    "WHATSAPP_ACCESS_TOKEN": "test-access",
    "WHATSAPP_PHONE_NUMBER_ID": "111",
    "VERDE_LLAMA_TOKEN": "test-llama",
    "WHATSAPP_MODE_FILE": os.path.join(tempfile.mkdtemp(), "mode"),
    "WHATSAPP_ALLOWED_NUMBERS": "",
})

import whatsapp_webhook as wh  # noqa: E402

SHARED = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "Switchboard", "tests", "shared-questions.json")


class SharedQuestions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(SHARED, encoding="utf-8") as f:
            cls.data = json.load(f)

    def test_questions(self):
        self.assertGreater(len(self.data["questions"]), 400)
        for c in self.data["questions"]:
            q = c["q"]
            self.assertEqual(wh.safety_reply(q), c["safety"], q)
            self.assertEqual(wh.fact_for(q), c["fact"], q)
            self.assertEqual(wh.built_in_answer(q), c["answer"], q)

    def test_photo_labels(self):
        for c in self.data["labels"]:
            self.assertEqual(wh.class_from_label(c["label"]), c["class"], c["label"])

    def test_knowledge_files_match(self):
        pi = os.path.join(os.path.dirname(os.path.abspath(__file__)), "knowledge_uk.json")
        sb = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "Switchboard", "src", "knowledge.json")
        with open(pi, "rb") as a, open(sb, "rb") as b:
            self.assertEqual(a.read(), b.read(), "Switchboard/src/knowledge.json must be identical to Pi/knowledge_uk.json")


if __name__ == "__main__":
    unittest.main()
