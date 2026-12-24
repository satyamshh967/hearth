"""Quick replies and topics must react to words, not to letters inside other words."""
import pytest

from services.core.llm.rule_fallback import RuleBasedLLMFallback

llm = RuleBasedLLMFallback()


async def labels(text):
    return [r.label for r in (await llm.detect_question_and_replies(text, "", "")).replies]


@pytest.mark.asyncio
@pytest.mark.parametrize("text", [
    "Could you please pass the water jug across the table?",  # ac
    "Did the team have a great photo?",                       # tea, eat, hot
    "Is the weather fantastic?",                              # eat, fan
])
async def test_letters_inside_other_words_do_not_choose_the_replies(text):
    assert (await labels(text))[0] == "Yes / Absolutely"


@pytest.mark.asyncio
@pytest.mark.parametrize("text, first", [
    ("Would you like some tea?", "Yes, a little"),
    ("Have you taken both tablets?", "Already taken"),
    ("Should I turn down the AC?", "AC is too cold"),
])
async def test_the_words_themselves_still_do(text, first):
    assert (await labels(text))[0] == first


@pytest.mark.asyncio
async def test_a_question_without_a_question_mark():
    assert await labels("should I close the window") != []


@pytest.mark.asyncio
async def test_recap_topic_uses_words_too():
    recap = await llm.generate_catchup_recap([{"speaker": "A", "text": "He won a medal in training."}])  # dal, train
    assert recap.key_topic == "General conversation"
