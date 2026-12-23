"""
Flow tests for the WhatsApp handoff (SCRUM-30). Meta, the classifier and Llama are all faked,
so nothing leaves this computer and no token is needed.
Run from the Pi folder:  python -m unittest test_whatsapp_handoff -v
"""
import io
import json
import os
import tempfile
import unittest
from unittest import mock

# The handler reads its settings when it is imported, so these go in first (all made-up values).
_TMP = tempfile.mkdtemp()
os.environ.update({
    "WHATSAPP_VERIFY_TOKEN": "test-verify",
    "WHATSAPP_APP_SECRET": "test-secret",
    "WHATSAPP_ACCESS_TOKEN": "test-access",
    "WHATSAPP_PHONE_NUMBER_ID": "111",
    "VERDE_LLAMA_TOKEN": "test-llama",
    "WHATSAPP_MODE_FILE": os.path.join(_TMP, "mode"),
    "WHATSAPP_ALLOWED_NUMBERS": "",
    "WHATSAPP_LEGACY_PHONE_RELAY": "1",   # these tests still cover the old phone relay
})

import handoff  # noqa: E402
import whatsapp_webhook as wh  # noqa: E402

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 50
SENDER = "447700900001"
OTHER = "447700900002"
TOKEN = {"X-Token": "test-llama"}

CLASSIFIER_RESULT = {"label": "Glass", "confidence": 0.91, "uncertain": False, "bin": "Glass recycling",
                     "steps": ["Rinse it.", "Lids off."], "warnings": ["Not window glass."], "why_it_matters": "Glass recycles forever."}


class Resp:
    def __init__(self, status=200, data=None, content=b""):
        self.status_code = status
        self._data = data if data is not None else {}
        self.content = content
        self.text = json.dumps(self._data)

    def json(self):
        return self._data


class FakeNet:
    """Stands in for requests.post / requests.get. Records what the bot sends to Meta and Llama."""

    def __init__(self):
        self.media_status = 200
        self.llama_answer = "LLAMA SAYS HELLO"
        self.posts = []

    def post(self, url, **kw):
        self.posts.append((url, kw))
        if url.endswith("/media"):
            return Resp(self.media_status, {"id": "MEDIA1"})
        if url.endswith("/messages"):
            return Resp(200, {})
        if url.endswith("/ask"):
            return Resp(200, {"answer": self.llama_answer})
        if url.endswith("/classify"):
            return Resp(200, CLASSIFIER_RESULT)
        return Resp(404)

    def get(self, url, **kw):
        if url.endswith("/PIC1"):                       # Meta's media lookup
            return Resp(200, {"url": "https://example.test/file"})
        return Resp(200, content=JPEG)                  # the picture itself

    def messages(self):
        return [kw["json"] for url, kw in self.posts if url.endswith("/messages")]

    def texts(self):
        return [m["text"]["body"] for m in self.messages() if m["type"] == "text"]

    def images(self):
        return [m["image"] for m in self.messages() if m["type"] == "image"]

    def uploads(self):
        return [kw for url, kw in self.posts if url.endswith("/media")]

    def asks(self):
        return [kw["json"] for url, kw in self.posts if url.endswith("/ask")]


def text_msg(body, sender=SENDER, mid="m"):
    return {"id": mid, "from": sender, "type": "text", "text": {"body": body}}


def scan_form(photo=JPEG, **result_changes):
    result = dict(CLASSIFIER_RESULT)
    result.update(result_changes)
    data = {"payload": json.dumps({"kind": "scan", "result": result})}
    if photo is not None:
        data["photo"] = (io.BytesIO(photo), "photo.jpg")
    return data


class Base(unittest.TestCase):
    def setUp(self):
        wh.HANDOFFS = handoff.HandoffStore()
        wh.WRONG_CODES = handoff.WrongCodeLimiter()
        wh.SESSIONS = handoff.SessionStore()
        wh.set_mode("pi")
        self.net = FakeNet()
        for patcher in (mock.patch.object(wh.requests, "post", self.net.post),
                        mock.patch.object(wh.requests, "get", self.net.get)):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.client = wh.phone_app.test_client()

    def hand_over(self, **kw):
        r = self.client.post("/phone/handoff", headers=TOKEN, content_type="multipart/form-data", **kw)
        self.assertEqual(r.status_code, 200, r.get_data(as_text=True))
        return r.get_json()["code"]

    def send(self, body, sender=SENDER):
        wh.handle_message(text_msg(body, sender))


class RelayEndpoint(Base):
    def test_needs_the_token(self):
        r = self.client.post("/phone/handoff", data=scan_form(), content_type="multipart/form-data")
        self.assertEqual(r.status_code, 403)
        r = self.client.post("/phone/handoff", data=scan_form(), content_type="multipart/form-data",
                             headers={"X-Token": "wrong"})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(len(wh.HANDOFFS), 0)

    def test_gives_a_code_and_a_time_limit(self):
        r = self.client.post("/phone/handoff", headers=TOKEN, content_type="multipart/form-data", data=scan_form())
        body = r.get_json()
        self.assertEqual(len(body["code"]), handoff.CODE_LENGTH)
        self.assertEqual(body["expires_in"], 30 * 60)

    def test_rejects_bad_input_without_echoing_it(self):
        for data in [{"payload": "not json"}, scan_form(photo=b"<html>no</html>"), {"payload": json.dumps({"kind": "x"})}]:
            r = self.client.post("/phone/handoff", headers=TOKEN, content_type="multipart/form-data", data=data)
            self.assertEqual(r.status_code, 400)
            self.assertNotIn("not json", r.get_data(as_text=True))
        self.assertEqual(len(wh.HANDOFFS), 0)

    def test_is_not_on_the_public_webhook(self):
        self.assertEqual(wh.app.test_client().post("/phone/handoff", headers=TOKEN).status_code, 404)


class ScanHandoff(Base):
    def test_photo_and_answer_arrive_on_whatsapp(self):
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        up = self.net.uploads()
        self.assertEqual(len(up), 1)
        self.assertEqual(up[0]["data"]["type"], "image/jpeg")
        self.assertEqual(up[0]["files"]["file"][1], JPEG)
        image = self.net.images()[0]
        self.assertEqual(image["id"], "MEDIA1")
        self.assertIn("Glass (91% sure)", image["caption"])
        self.assertIn("Put it in: Glass recycling", image["caption"])
        self.assertNotIn("What to do", image["caption"])
        texts = self.net.texts()
        self.assertEqual(len(texts), 1)
        self.assertIn("What to do:", texts[0])
        self.assertIn("1. Rinse it.", texts[0])
        self.assertEqual(self.net.messages()[0]["to"], SENDER)

    def test_the_code_works_once(self):
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        before = len(self.net.images())
        self.send(f"My scan: {code}")
        self.assertEqual(len(self.net.images()), before)
        self.assertEqual(self.net.texts()[-1], wh.BAD_CODE_REPLY)

    def test_photo_is_dropped_once_used(self):
        code = self.hand_over(data=scan_form())
        self.assertEqual(len(wh.HANDOFFS), 1)
        self.send(f"My scan: {code}")
        self.assertEqual(len(wh.HANDOFFS), 0)

    def test_a_wrong_code_does_not_use_up_the_real_one(self):
        code = self.hand_over(data=scan_form())
        self.send("My scan: AAAAAA", OTHER)
        self.assertEqual(self.net.texts()[-1], wh.BAD_CODE_REPLY)
        self.send(f"My scan: {code}")
        self.assertEqual(len(self.net.images()), 1)

    def test_guessing_is_stopped(self):
        code = self.hand_over(data=scan_form())
        for _ in range(handoff.MAX_WRONG):
            self.send("My scan: AAAAAA", OTHER)
        self.send(f"My scan: {code}", OTHER)           # even the right code, right now
        self.assertEqual(self.net.texts()[-1], wh.TOO_MANY_CODES_REPLY)
        self.assertEqual(len(self.net.images()), 0)
        self.send(f"My scan: {code}", SENDER)           # someone else is not affected
        self.assertEqual(len(self.net.images()), 1)

    def test_scan_without_a_photo_sends_the_words_only(self):
        code = self.hand_over(data=scan_form(photo=None))
        self.send(f"My scan: {code}")
        self.assertEqual(self.net.images(), [])
        self.assertEqual(self.net.uploads(), [])
        self.assertIn("What to do:", self.net.texts()[0])
        self.assertIn("Put it in: Glass recycling", self.net.texts()[0])

    def test_if_meta_refuses_the_picture_the_words_still_go_out(self):
        self.net.media_status = 500
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        self.assertEqual(self.net.images(), [])
        self.assertEqual(len(self.net.texts()), 1)
        self.assertIn("Put it in: Glass recycling", self.net.texts()[0])
        self.assertIn("What to do:", self.net.texts()[0])

    def test_codes_and_messages_stay_out_of_the_log(self):
        with self.assertLogs("verde-whatsapp", level="INFO") as logs:
            code = self.hand_over(data=scan_form())
            self.send(f"My scan: {code}")
            self.send("Does it need washing first?")
        everything = "\n".join(logs.output)
        self.assertNotIn(code, everything)
        self.assertNotIn("washing", everything)
        self.assertNotIn(SENDER, everything)


class FollowUps(Base):
    def test_a_follow_up_is_answered_about_the_scanned_item(self):
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        question = "Does it need washing first?"
        self.assertIsNone(wh.fact_for(question))        # on its own, Verde would have no fact for this
        self.send(question)
        ask = self.net.asks()[-1]
        self.assertIn("Glass", ask["fact"])
        self.assertIn("We are talking about: Glass", ask["question"])
        self.assertTrue(ask["question"].startswith(question))
        self.assertIn("LLAMA SAYS HELLO", self.net.texts()[-1])

    def test_without_a_scan_the_same_question_gets_no_guess(self):
        self.send("Does it need washing first?")
        self.assertEqual(self.net.asks(), [])
        self.assertEqual(self.net.texts()[-1], wh.ANSWER_UNKNOWN)

    def test_asking_about_another_item_changes_the_topic(self):
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        self.send("Can I recycle batteries?")
        self.assertIn("atter", self.net.asks()[-1]["fact"])
        self.send("Does it need washing first?")
        self.assertIn("atter", self.net.asks()[-1]["fact"])

    def test_chat_memory_is_per_person(self):
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        self.send("Does it need washing first?", OTHER)
        self.assertEqual(self.net.asks(), [])

    def test_a_greeting_stays_a_greeting(self):
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        self.send("hello")
        self.assertEqual(self.net.texts()[-1], wh.ANSWER_HELLO)

    def test_an_unsure_scan_does_not_set_a_topic(self):
        code = self.hand_over(data=scan_form(uncertain=True, confidence=0.4))
        self.send(f"My scan: {code}")
        self.assertIn("not very sure", self.net.texts()[0] if not self.net.images() else self.net.images()[0]["caption"])
        self.send("Does it need washing first?")
        self.assertEqual(self.net.asks(), [])

    def test_safety_check_still_comes_first(self):
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        self.send("I want to die")
        self.assertEqual(self.net.texts()[-1], wh.SAFETY_REPLY)
        self.assertEqual(self.net.asks(), [])

    def test_phone_mode_still_falls_back_to_the_checked_fact(self):
        patch = mock.patch.object(wh, "LEGACY_PHONE_RELAY", True)     # the old relay only runs when it is switched on
        patch.start()
        self.addCleanup(patch.stop)
        wh.set_mode("phone")
        code = self.hand_over(data=scan_form())
        self.send(f"My scan: {code}")
        self.send("Does it need washing first?")
        self.assertIn("Glass", self.net.texts()[-1])
        self.assertIn(wh.PHONE_OFFLINE_NOTE, self.net.texts()[-1])


class ChatHandoff(Base):
    def chat_form(self, messages):
        return {"payload": json.dumps({"kind": "chat", "messages": messages})}

    def test_the_chat_is_picked_up_and_carries_on(self):
        code = self.hand_over(data=self.chat_form([
            {"from": "user", "text": "Can I recycle a pizza box?"},
            {"from": "verde", "text": "The clean cardboard can be recycled."}]))
        self.send(f"My scan: {code}")
        self.assertEqual(self.net.images(), [])
        reply = self.net.texts()[-1]
        self.assertIn("Picked up your chat", reply)
        self.assertIn("The clean cardboard can be recycled.", reply)
        self.send("Does it need washing first?")
        self.assertIn("izza", self.net.asks()[-1]["fact"])

    def test_a_chat_with_no_known_topic_still_works(self):
        code = self.hand_over(data=self.chat_form([{"from": "user", "text": "Hello there"}]))
        self.send(f"My scan: {code}")
        self.assertIn("Picked up your chat", self.net.texts()[-1])
        self.send("Does it need washing first?")
        self.assertEqual(self.net.asks(), [])


class OldBehaviour(Base):
    def test_a_plain_question_is_still_answered_by_llama_with_its_checked_fact(self):
        self.send("Can I recycle pizza boxes?")
        ask = self.net.asks()[-1]
        self.assertNotIn("We are talking about", ask["question"])
        self.assertEqual(ask["question"], "Can I recycle pizza boxes?")
        self.assertIn("izza", ask["fact"])

    def test_an_unknown_question_still_gets_the_built_in_reply(self):
        self.send("What is the weather like?")
        self.assertEqual(self.net.texts()[-1], wh.ANSWER_UNKNOWN)
        self.assertEqual(self.net.asks(), [])

    def test_a_photo_sent_on_whatsapp_is_still_classified_and_answered(self):
        wh.handle_message({"id": "p1", "from": SENDER, "type": "image", "image": {"id": "PIC1"}})
        self.assertEqual(self.net.images(), [])
        self.assertIn("Glass (91% sure)", self.net.texts()[0])
        self.assertIn("What to do:", self.net.texts()[0])
        # ... and a follow-up now knows what the photo was
        self.send("Does it need washing first?")
        self.assertIn("Glass", self.net.asks()[-1]["fact"])

    def test_other_message_types_still_get_the_help_line(self):
        wh.handle_message({"id": "s1", "from": SENDER, "type": "sticker"})
        self.assertIn("I can read text and photos", self.net.texts()[-1])

    def test_a_text_that_only_looks_like_a_code_is_a_normal_question(self):
        self.send("my scan: glassy")
        self.assertEqual(self.net.texts()[-1], wh.ANSWER_UNKNOWN)


if __name__ == "__main__":
    unittest.main()
