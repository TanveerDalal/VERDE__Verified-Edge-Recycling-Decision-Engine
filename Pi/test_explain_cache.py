"""
SCRUM-46: scan explanations are stored after Llama writes them, so the same item is explained instantly next time.
Free questions (/ask) are never stored. Llama itself is replaced by a stand-in here, so this runs anywhere.
Run from the Pi folder:  python -m unittest test_explain_cache -v
"""
import json
import os
import tempfile
import unittest
from unittest import mock

_TMP = tempfile.mkdtemp()
os.environ.update({"VERDE_LLAMA_TOKEN": "test-llama", "LLAMA_CACHE_FILE": os.path.join(_TMP, "start.json")})
import llama_server as ls  # noqa: E402

HEAD = {"X-Token": "test-llama"}
STATS = {"load_s": 0.0, "first_token_s": 5.6, "generated_tokens": 60, "tokens_per_s": 2.5, "warm": True}


class FakeLlama:
    """Stands in for the 8B model: counts how many times it is asked."""

    def __init__(self):
        self.calls = 0

    def __call__(self, prompt):
        self.calls += 1
        return f"answer {self.calls}", dict(STATS)


class ExplainCache(unittest.TestCase):
    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(), "cache.json")
        ls.explain_cache = ls.ExplainCache(self.path)
        self.fake = FakeLlama()
        patcher = mock.patch.object(ls, "run_llama", self.fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = ls.app.test_client()

    def explain(self, label="plastic", confidence=0.95):
        return self.client.post("/explain", json={"label": label, "confidence": confidence}, headers=HEAD)

    def test_second_scan_of_the_same_item_is_stored(self):
        first = self.explain().get_json()
        second = self.explain().get_json()
        self.assertEqual(self.fake.calls, 1)
        self.assertNotIn("cached", first)
        self.assertTrue(second["cached"])
        self.assertEqual(first["explanation"], second["explanation"])
        self.assertEqual(second["label"], "plastic")
        self.assertEqual(second["tokens_per_s"], STATS["tokens_per_s"])      # same fields the app already reads

    def test_exact_percentage_does_not_matter_but_unsure_does(self):
        self.explain(confidence=0.95)
        self.explain(confidence=0.80)                                         # still sure: same stored answer
        self.assertEqual(self.fake.calls, 1)
        self.explain(confidence=0.05)                                         # not sure: its own answer
        self.assertEqual(self.fake.calls, 2)
        self.assertEqual(self.explain(confidence=0.10).get_json()["explanation"], "answer 2")

    def test_no_confidence_shares_the_sure_answer(self):
        self.explain(confidence=0.95)
        self.client.post("/explain", json={"label": "plastic"}, headers=HEAD)
        self.assertEqual(self.fake.calls, 1)

    def test_different_items_get_different_answers(self):
        self.explain("glass")
        self.explain("metal")
        self.assertEqual(self.fake.calls, 2)

    def test_the_percentage_is_not_in_the_prompt(self):
        self.assertNotIn("%", ls.build_prompt("plastic", 0.93))
        self.assertIn("NOT sure", ls.build_prompt("plastic", 0.05))

    def test_a_stored_answer_still_comes_while_llama_is_busy_a_new_one_does_not(self):
        self.explain("glass")
        with ls.busy:
            self.assertEqual(self.explain("glass").status_code, 200)
            self.assertEqual(self.explain("metal").status_code, 429)

    def test_survives_a_restart(self):
        self.explain()
        ls.explain_cache = ls.ExplainCache(self.path)                         # a new process reads the file
        again = self.explain().get_json()
        self.assertTrue(again["cached"])
        self.assertEqual(self.fake.calls, 1)
        self.assertFalse(os.path.exists(self.path + ".tmp"))

    def test_changing_the_wording_makes_old_answers_unused(self):
        self.explain()
        with mock.patch.object(ls, "SYSTEM", ls.SYSTEM + " Be brief."):
            self.explain()
        self.assertEqual(self.fake.calls, 2)

    def test_changing_the_model_makes_old_answers_unused(self):
        self.explain()
        with mock.patch.object(ls, "MODEL", "/somewhere/another_model.pte"):
            self.explain()
        self.assertEqual(self.fake.calls, 2)

    def test_a_damaged_file_is_ignored(self):
        with open(self.path, "w", encoding="utf-8") as f:
            f.write("{not json")
        ls.explain_cache = ls.ExplainCache(self.path)
        self.assertEqual(len(ls.explain_cache), 0)
        self.explain()
        self.assertEqual(json.load(open(self.path, encoding="utf-8")).__len__(), 1)   # and it is repaired

    def test_entries_without_an_answer_are_dropped_on_load(self):
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump({"a": {"answer": "", "stats": {}}, "b": "text", "c": {"answer": "ok", "stats": {}}}, f)
        self.assertEqual(len(ls.ExplainCache(self.path)), 1)

    def test_a_failed_answer_is_not_stored(self):
        with mock.patch.object(ls, "run_llama", side_effect=RuntimeError("boom")):
            self.assertEqual(self.explain().status_code, 500)
        self.assertEqual(len(ls.explain_cache), 0)
        self.assertFalse(ls.busy.locked())

    def test_questions_are_never_stored(self):
        reply = self.client.post("/ask", json={"question": "Can I recycle pizza boxes?"}, headers=HEAD)
        self.assertEqual(reply.status_code, 200)
        self.assertEqual(len(ls.explain_cache), 0)
        self.assertFalse(os.path.exists(self.path))
        self.client.post("/ask", json={"question": "Can I recycle pizza boxes?"}, headers=HEAD)
        self.assertEqual(self.fake.calls, 2)                                   # asked again, not remembered

    def test_token_and_label_checks_still_work(self):
        self.assertEqual(self.client.post("/explain", json={"label": "plastic"}).status_code, 401)
        self.assertEqual(self.client.post("/explain", json={"label": "nope"}, headers=HEAD).status_code, 400)
        self.assertEqual(self.client.post("/prewarm").status_code, 401)

    def test_prewarm_stores_every_item_sure_and_not_sure_once(self):
        ls.prewarm_worker()
        self.assertEqual(len(ls.explain_cache), len(ls.ADVICE) * 2)
        calls = self.fake.calls
        ls.prewarm_worker()                                                   # nothing missing: Llama is not asked
        self.assertEqual(self.fake.calls, calls)
        self.explain("glass", 0.99)                                           # a real scan afterwards is a hit
        self.assertEqual(self.fake.calls, calls)
        self.assertFalse(ls.busy.locked())
        self.assertFalse(ls.prewarming.is_set())

    def test_prewarm_skips_what_is_already_stored(self):
        self.explain("glass", 0.99)
        ls.prewarm_worker()
        self.assertEqual(self.fake.calls, 1 + len(ls.ADVICE) * 2 - 1)

    def test_prewarm_stops_cleanly_when_llama_fails(self):
        with mock.patch.object(ls, "run_llama", side_effect=RuntimeError("boom")):
            ls.prewarming.set()
            ls.prewarm_worker()
        self.assertFalse(ls.prewarming.is_set())
        self.assertFalse(ls.busy.locked())

    def test_prewarm_endpoint_starts_once(self):
        with mock.patch.object(ls.threading, "Thread") as thread:
            first = self.client.post("/prewarm", headers=HEAD).get_json()
            second = self.client.post("/prewarm", headers=HEAD).get_json()
        ls.prewarming.clear()
        self.assertTrue(first["started"])
        self.assertTrue(second["already_running"])
        self.assertEqual(thread.call_count, 1)
        self.assertEqual(first["total"], len(ls.ADVICE) * 2)

    def test_health_shows_how_many_are_stored(self):
        self.explain()
        health = self.client.get("/health").get_json()
        self.assertEqual(health["stored_explanations"], 1)
        self.assertFalse(health["prewarming"])


if __name__ == "__main__":
    unittest.main()
