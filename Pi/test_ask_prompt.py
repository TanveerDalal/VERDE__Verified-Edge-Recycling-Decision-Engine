"""
SCRUM-50: free questions (/ask) use a shorter prompt and ask for one or two short sentences, to cut the wait.
The scan explanations (/explain) must keep their exact old prompt, because the stored answers are keyed on it.
Run from the Pi folder:  python -m unittest test_ask_prompt -v
"""
import os
import tempfile
import unittest

os.environ.update({"VERDE_LLAMA_TOKEN": "test-llama", "LLAMA_CACHE_FILE": os.path.join(tempfile.mkdtemp(), "c.json")})
import llama_server as ls  # noqa: E402

FACT = "Pizza boxes → Mixed recycling bin. Clean card can go in; greasy bits go in general waste."


class AskPrompt(unittest.TestCase):
    def test_ask_uses_its_own_short_instructions(self):
        p = ls.build_ask_prompt("can I recycle a pizza box", FACT)
        self.assertIn(ls.ASK_SYSTEM, p)
        self.assertNotIn(ls.SYSTEM, p)
        self.assertIn("one or two short", p)
        self.assertIn(FACT, p)
        self.assertIn("can I recycle a pizza box", p)

    def test_ask_prompt_is_shorter_than_the_old_one(self):
        old_system = ("You are VERDE, a friendly UK recycling assistant. Use ONLY the facts you are given. "
                      "Do not add other rules, bin colours or council names. Answer in 2 or 3 short sentences "
                      "in plain English. If the facts say the result is uncertain, say you are not sure and "
                      "suggest checking with the local council.")
        self.assertEqual(old_system, ls.SYSTEM, "SYSTEM must stay exactly as it was (stored explanations depend on it)")
        self.assertLess(len(ls.ASK_SYSTEM), len(old_system))

    def test_ask_keeps_never_warnings_and_the_council_fallback(self):
        self.assertIn("never", ls.ASK_SYSTEM.lower())
        self.assertIn("local council", ls.ASK_SYSTEM)
        self.assertIn("ONLY the facts", ls.ASK_SYSTEM)

    def test_no_fact_question_still_asks_for_a_short_answer(self):
        p = ls.build_ask_prompt("what is the meaning of life", None)
        self.assertIn("one or two short sentences", p)
        self.assertIn("local council", p)

    def test_scan_explain_prompts_are_unchanged(self):
        before = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "explain_prompts_before.txt"),
                      encoding="utf-8").read() if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "explain_prompts_before.txt")) else None
        prompts = [ls.build_prompt(k, c) for k in sorted(ls.ADVICE) for c in (1.0, 0.0)]
        self.assertEqual(len(prompts), 16)
        for p in prompts:
            self.assertIn(ls.SYSTEM, p)
            self.assertNotIn(ls.ASK_SYSTEM, p)
        if before is not None:
            self.assertEqual(before, "\n=====\n".join(prompts))


if __name__ == "__main__":
    unittest.main()
