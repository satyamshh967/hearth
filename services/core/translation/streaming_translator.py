"""
Demo translator: a small built-in phrasebook, not machine translation.

Only a sentence that is exactly one of the known phrases is translated; anything else returns "",
so the app shows the original instead of a guess. Speech into English does not come through here:
in listening mode Whisper translates it itself (see ws.py).
shortcut: about 50 phrases from English only, replace with an OPUS-MT/CTranslate2 model for real use.
"""

import time


class StreamingTranslator:
    def __init__(self):
        self.instant_phrasebook = {
            ("en", "es"): {
                "hello": "hola", "thank you": "gracias", "please": "por favor",
                "yes": "sí", "no": "no", "how are you": "¿cómo estás?",
                "good morning": "buenos días", "good night": "buenas noches",
                "water": "agua", "food": "comida", "medicine": "medicina",
                "did you take your medicine": "¿tomaste tu medicina?",
                "please pass the water": "por favor pasa el agua",
                "we are going tomorrow": "nos vamos mañana",
                "dinner is ready": "la cena está lista",
                "are you feeling cold": "¿tienes frío?",
                "blood pressure": "presión arterial",
            },
            ("en", "hi"): {
                "hello": "नमस्ते", "thank you": "धन्यवाद", "please": "कृपया",
                "yes": "हाँ", "no": "नहीं", "how are you": "आप कैसे हैं?",
                "good morning": "शुभ प्रभात", "good night": "शुभ रात्रि",
                "water": "पानी", "tea": "चाय", "food": "खाना", "medicine": "दवाई",
                "did you take your medicine": "क्या आपने अपनी दवाई ली?",
                "please pass the water": "कृपया पानी पास करें",
                "dinner is ready": "खाना तैयार है",
                "blood pressure": "रक्तचाप",
            },
            ("en", "fr"): {
                "hello": "bonjour", "thank you": "merci", "please": "s'il vous plaît",
                "yes": "oui", "no": "non", "how are you": "comment allez-vous?",
                "water": "eau", "medicine": "médicament", "dinner": "dîner",
            },
            ("en", "de"): {
                "hello": "hallo", "thank you": "danke", "please": "bitte",
                "yes": "ja", "no": "nein", "how are you": "wie geht es dir?",
                "water": "wasser", "medicine": "medizin", "dinner": "abendessen",
            }
        }

    def should_translate_clause(self, uncommitted_text: str, last_translate_time: float) -> bool:
        """Determines if enough committed text has accumulated to emit a translation clause."""
        words = uncommitted_text.strip().split()
        if not words:
            return False
        
        # Clause trigger 1: Punctuation mark at end
        if uncommitted_text.strip()[-1] in {",", ".", "!", "?", ";", ":"}:
            return True

        # Clause trigger 2: >= 6 new words
        if len(words) >= 6:
            return True

        # Clause trigger 3: Pause >= 600ms and at least 3 words
        if len(words) >= 3 and (time.time() - last_translate_time) >= 0.60:
            return True

        return False

    def translate_text(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
    ) -> str:
        """The translation of a known phrase, or "" when there is none."""
        if not text.strip():
            return ""

        # Same language -> identity (captions mode)
        if source_lang == target_lang:
            return text

        pair_key = (source_lang.lower(), target_lang.lower())
        
        # Check phrasebook for exact phrase match
        norm = text.lower().strip().rstrip(".?!,")
        if pair_key in self.instant_phrasebook and norm in self.instant_phrasebook[pair_key]:
            return self.instant_phrasebook[pair_key][norm]

        return ""
