> **Script for a video that has not been recorded.** Film only what the app really does on the day. In particular,
> check the spoken claims about speed against [benchmarks.md](benchmarks.md). The name alert for "Dadaji" needs
> **Settings, Listen for: Family words**.

# Hearth — 90-Second Demo Video Script & GIF Shot List

---

## 1. 90-Second Demo Video Script

**Title**: *Hearth — Bringing Dadaji Back to the Dinner Table*  
**Duration**: 90 seconds (1:30)  
**Music**: Warm, gentle acoustic guitar background; dips during spoken lines.

| Time | Visual / Screen Action | Voiceover / Audio |
| :---: | :--- | :--- |
| **0:00 - 0:12** | **The Problem**: A bustling family dinner table. Four family members talking, laughing, passing bowls. Close-up on the grandfather (Dadaji) quietly looking down at his plate, unable to catch fast-moving dialogue across the table. | *"At family dinners, conversations move fast. For someone with hearing loss, that can mean slowly withdrawing from the banter, missing the jokes, and feeling isolated at your own table."* |
| **0:12 - 0:25** | **The Setup (Table-Mic Mode)**: A phone is set in the center of the table. A tablet is propped up in front of Dadaji. The phone camera scans a quick QR code on the tablet screen. The status badge shows that it is connected. | *"This is Hearth: private, offline live captioning built specifically for the family table. A phone acts as the center table-mic, and Dadaji's tablet becomes a clear, high-contrast display."* |
| **0:25 - 0:42** | **Live Speech & Vocabulary Biasing**: Daughter speaks: *"Dadaji, aapne Metformin li kya with warm water?"* Captions appear on the tablet in large text with speaker tags. Shows the same sentence before and after adding *"Metformin"* and *"Dadaji"* as personal words. | *"Captions never wait on a language model. Silero VAD and faster-whisper run on this computer, and the names, dishes and medicines you add help it recognise them."* |
| **0:42 - 0:58** | **Addressed-to-Me Alert & Quick Replies**: Someone mentions Dadaji in 3rd person (*"Dadaji went for a walk"*); screen stays calm. Then someone asks: *"Dadaji, thodi aur dal lenge?"* A yellow notice slides in, a soft chime plays, and 3 quick replies appear. Dadaji taps *"Haan beta, thodi si"* and the tablet flashes a giant high-contrast response card across the table. | *"Hearth knows the difference between talking ABOUT him and talking TO him. When addressed directly, a yellow notice appears with a chime. And with one tap, Dadaji can have a reply spoken or show a large card without straining."* |
| **0:58 - 1:12** | **"What Did I Miss?" & Medical Words**: Dadaji returns from looking away, taps **Recap**. A 2-sentence conversational recap pops up. Turn on **Explain medical words** in Settings and tap **Explain**: complex terms like *"presbycusis"* and *"postprandial hyperglycemia"* simplify into plain English with original text one tap away. | *"When he drifts away to eat, the Recap button shows what he missed. And medical words can be explained in everyday language."* |
| **1:12 - 1:30** | **Privacy Proof & Closing**: Close-up of Dadaji smiling, nodding, and passing the roti. Wi-Fi is switched off and captions carry on. Screen title: *Hearth — Open Source AI for the Family Table*. | *"Zero cloud servers. Zero telemetry. Open-source AI, on your own computer. Because everyone deserves a seat—and a voice—at the family table."* |

---

## 2. GIF Shot List (for README & Dev.to Blog Post)

### GIF 1: `table-mic-pairing.gif` (6 seconds)
- **Action**: Tablet displays the QR code. Phone scans code; both devices instantly lock into live synchronized caption session.
- **Key Element**: The first caption arriving on the tablet.

### GIF 2: `live-caption-stream.gif` (8 seconds)
- **Action**: Speaking Hindi-English code-switched sentence. Settled words appear in white and words that may still change in grey, followed by the final caption under the speaker's name (*Chachi*).
- **Key Element**: Low-confidence word with subtle dotted underline; font size slider animating from 18px to 36px.

### GIF 3: `addressed-alert-and-replies.gif` (8 seconds)
- **Action**: Speaker says *"Dadaji, aap thodi aur dal lenge?"*. A yellow notice slides in at the top and 3 quick replies appear at the bottom. Tap one: the reply fills the screen.
- **Key Element**: Full-screen yellow reply card.

### GIF 4: `what-did-i-miss.gif` (7 seconds)
- **Action**: Tap *Recap*. The "What did I miss?" dialog opens displaying 2-sentence conversational recap and names the speakers (*Chachi, Auntie, Bhaiya*).

### GIF 5: `tap-to-correct-lexicon.gif` (6 seconds)
- **Action**: Tapping misheard word in caption. A dialog opens with the sentence and the word; typing *"Metformin"*; hitting Save; word updates dynamically in the stream and SQLite lexicon.
