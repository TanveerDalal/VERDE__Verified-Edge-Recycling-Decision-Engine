"""
Tests for handoff.py (SCRUM-30). No network, no Flask.
Run from the Pi folder:  python -m unittest test_handoff -v
"""
import json
import unittest

import handoff

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 20
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class ParseCode(unittest.TestCase):
    def test_reads_the_message_the_app_prepares(self):
        self.assertEqual(handoff.parse_code("My scan: 4F7K9X"), "4F7K9X")

    def test_ignores_case_spacing_and_a_full_stop(self):
        self.assertEqual(handoff.parse_code("  my scan 4f7k9x. "), "4F7K9X")
        self.assertEqual(handoff.parse_code("MY SCAN:4F7K9X"), "4F7K9X")

    def test_other_text_is_not_a_code(self):
        for text in ["Where does glass go?", "my scan", "my scan: glassy", "my scan: 4F7K9", "my scan: 4F7K9XX",
                     "hello my scan: 4F7K9X", "", None]:
            self.assertIsNone(handoff.parse_code(text), text)

    def test_letters_that_look_alike_are_not_in_a_code(self):
        for ch in "0O1IL":
            self.assertNotIn(ch, handoff.CODE_ALPHABET)


class Store(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.store = handoff.HandoffStore(ttl=100, max_items=3, clock=self.clock)

    def test_code_has_the_right_shape(self):
        code = self.store.create({"kind": "scan"})
        self.assertEqual(len(code), handoff.CODE_LENGTH)
        self.assertTrue(all(c in handoff.CODE_ALPHABET for c in code))
        self.assertEqual(handoff.parse_code(f"My scan: {code}"), code)

    def test_a_code_works_once(self):
        code = self.store.create({"kind": "scan"}, JPEG, "image/jpeg")
        first = self.store.claim(code)
        self.assertEqual(first["photo"], JPEG)
        self.assertIsNone(self.store.claim(code))

    def test_wrong_code_gives_nothing(self):
        self.store.create({"kind": "scan"})
        self.assertIsNone(self.store.claim("AAAAAA"))
        self.assertEqual(len(self.store), 1)           # a wrong guess does not use up the real one

    def test_code_expires(self):
        code = self.store.create({"kind": "scan"}, JPEG, "image/jpeg")
        self.clock.advance(99)
        self.assertEqual(len(self.store), 1)
        self.clock.advance(2)
        self.assertEqual(len(self.store), 0)
        self.assertIsNone(self.store.claim(code))

    def test_oldest_is_dropped_when_full(self):
        codes = [self.store.create({"n": i}) for i in range(4)]
        self.assertEqual(len(self.store), 3)
        self.assertIsNone(self.store.claim(codes[0]))
        self.assertEqual(self.store.claim(codes[3])["payload"], {"n": 3})

    def test_codes_are_different(self):
        store = handoff.HandoffStore(ttl=100, max_items=500, clock=self.clock)
        codes = {store.create({}) for _ in range(300)}
        self.assertEqual(len(codes), 300)


class Limiter(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.limit = handoff.WrongCodeLimiter(max_wrong=3, window=60, clock=self.clock)

    def test_blocks_after_too_many_wrong_codes(self):
        for _ in range(2):
            self.limit.record_wrong("447700900001")
        self.assertFalse(self.limit.blocked("447700900001"))
        self.limit.record_wrong("447700900001")
        self.assertTrue(self.limit.blocked("447700900001"))

    def test_one_sender_does_not_block_another(self):
        for _ in range(3):
            self.limit.record_wrong("a")
        self.assertTrue(self.limit.blocked("a"))
        self.assertFalse(self.limit.blocked("b"))

    def test_block_ends_after_the_window(self):
        for _ in range(3):
            self.limit.record_wrong("a")
        self.clock.advance(61)
        self.assertFalse(self.limit.blocked("a"))

    def test_a_right_code_clears_the_count(self):
        self.limit.record_wrong("a")
        self.limit.record_wrong("a")
        self.limit.clear("a")
        self.limit.record_wrong("a")
        self.assertFalse(self.limit.blocked("a"))


class Sessions(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.sessions = handoff.SessionStore(ttl=100, max_items=2, clock=self.clock)

    def test_remembers_the_topic(self):
        self.sessions.start("a", "Glass", "Glass -> Glass recycling.")
        s = self.sessions.get("a")
        self.assertEqual((s.topic, s.fact), ("Glass", "Glass -> Glass recycling."))

    def test_unknown_sender_has_no_session(self):
        self.assertIsNone(self.sessions.get("nobody"))

    def test_forgets_after_a_quiet_spell(self):
        self.sessions.start("a", "Glass", "f")
        self.clock.advance(101)
        self.assertIsNone(self.sessions.get("a"))

    def test_asking_keeps_it_alive(self):
        self.sessions.start("a", "Glass", "f")
        self.clock.advance(60)
        self.assertIsNotNone(self.sessions.get("a"))
        self.clock.advance(60)
        self.assertIsNotNone(self.sessions.get("a"))

    def test_a_new_topic_replaces_the_old_one(self):
        self.sessions.start("a", "Glass", "f1")
        self.sessions.start("a", "Plastic", "f2")
        self.assertEqual(self.sessions.get("a").topic, "Plastic")

    def test_least_recent_is_dropped_when_full(self):
        self.sessions.start("a", "A", "f")
        self.sessions.start("b", "B", "f")
        self.sessions.start("c", "C", "f")
        self.assertIsNone(self.sessions.get("a"))
        self.assertIsNotNone(self.sessions.get("c"))

    def test_holds_no_messages(self):
        self.assertEqual(handoff.Session.__slots__, ("topic", "fact", "updated"))


def scan_payload(**changes):
    result = {"label": "Glass", "confidence": 0.88, "uncertain": False, "bin": "Glass recycling",
              "steps": ["Rinse the jar.", "Take the lid off."], "warnings": [], "why_it_matters": "Glass can be recycled forever."}
    result.update(changes)
    return json.dumps({"kind": "scan", "result": result})


class Validate(unittest.TestCase):
    big = 1000

    def test_good_scan_with_a_photo(self):
        clean, mime = handoff.validate_payload(scan_payload(), JPEG, self.big)
        self.assertEqual(mime, "image/jpeg")
        self.assertEqual(clean["kind"], "scan")
        self.assertEqual(clean["result"]["label"], "Glass")
        self.assertEqual(clean["result"]["steps"], ["Rinse the jar.", "Take the lid off."])

    def test_good_scan_without_a_photo(self):
        clean, mime = handoff.validate_payload(scan_payload(), None, self.big)
        self.assertIsNone(mime)
        self.assertEqual(clean["kind"], "scan")

    def test_png_is_accepted(self):
        self.assertEqual(handoff.validate_payload(scan_payload(), PNG, self.big)[1], "image/png")

    def test_photo_must_really_be_an_image(self):
        with self.assertRaises(ValueError):
            handoff.validate_payload(scan_payload(), b"<html>not a photo</html>", self.big)
        with self.assertRaises(ValueError):
            handoff.validate_payload(scan_payload(), b"", self.big)

    def test_photo_size_limit(self):
        with self.assertRaises(ValueError):
            handoff.validate_payload(scan_payload(), JPEG + b"0" * 2000, self.big)

    def test_rejects_bad_json_and_bad_kind(self):
        for raw in ["", "not json", "[]", json.dumps({"kind": "other"}), json.dumps({})]:
            with self.assertRaises(ValueError, msg=raw):
                handoff.validate_payload(raw, None, self.big)

    def test_rejects_bad_scan_fields(self):
        for changes in [{"confidence": 1.5}, {"confidence": "high"}, {"confidence": True}, {"uncertain": "yes"},
                        {"label": ""}, {"steps": "Rinse it"}, {"bin": 5}]:
            with self.assertRaises(ValueError, msg=str(changes)):
                handoff.validate_payload(scan_payload(**changes), None, self.big)

    def test_long_text_is_cut_not_trusted(self):
        clean, _ = handoff.validate_payload(scan_payload(steps=["x" * 5000] * 9), None, self.big)
        self.assertEqual(len(clean["result"]["steps"]), 5)
        self.assertEqual(len(clean["result"]["steps"][0]), 300)

    def test_unknown_fields_are_dropped(self):
        clean, _ = handoff.validate_payload(scan_payload(secret="x", extra=[1]), None, self.big)
        self.assertNotIn("secret", clean["result"])
        self.assertNotIn("extra", clean["result"])

    def test_good_chat(self):
        raw = json.dumps({"kind": "chat", "messages": [{"from": "user", "text": "Can I recycle a pizza box?"},
                                                         {"from": "verde", "text": "The clean cardboard can be."}]})
        clean, mime = handoff.validate_payload(raw, None, self.big)
        self.assertEqual(clean["kind"], "chat")
        self.assertEqual(len(clean["messages"]), 2)
        self.assertIsNone(mime)

    def test_chat_rejects_a_photo_and_bad_messages(self):
        raw = json.dumps({"kind": "chat", "messages": [{"from": "user", "text": "hi"}]})
        with self.assertRaises(ValueError):
            handoff.validate_payload(raw, JPEG, self.big)
        for messages in [[], "hi", [{"from": "robot", "text": "x"}], [{"from": "user", "text": 5}],
                         [{"from": "user", "text": "  "}], [{"from": "user", "text": "x"}] * 7]:
            with self.assertRaises(ValueError, msg=str(messages)):
                handoff.validate_payload(json.dumps({"kind": "chat", "messages": messages}), None, self.big)


if __name__ == "__main__":
    unittest.main()
