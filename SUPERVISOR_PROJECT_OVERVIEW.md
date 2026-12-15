# ElimuPap — System Capabilities vs. Proposal Objectives & Added Enhancements

**Project:** ElimuPap — AI-Powered Academic Support System for University Students  
**Prepared for:** Project Supervisor Review  
**Document Purpose:** Maps what the deployed system currently does directly against the original **Proposal Section 1.3 (Objectives)** and **Section 1.4 (Scope)**, and clearly highlights all **additional features built beyond the proposal**.

---

## 1. Proposal Main Objective Alignment (Section 1.3.1)

> _"To develop ElimuPap, an AI-powered academic support system that enables university students to upload and manage lecture notes, generate concise summaries, ask document-based questions through a Retrieval-Augmented Generation (RAG) tutor, identify weak learning areas from quiz performance, and receive personalised study plans based on their academic needs."_

**Overall Status:** Core end-to-end platform is implemented and deployed (React + Vite frontend on Vercel, FastAPI backend on Render, MongoDB database, Groq AI inference), along with offline/PWA support and multiple extra study workflows.

---

## 2. Specific Objectives Traceability Matrix (Section 1.3.2)

| Proposal Objective                                                                                                                                                                                  | Implemented System Capability                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Implementation Notes & Honest Evaluation Status                                                                                                                                                                                                                                                                                                                                          |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Objective (i): Notes-Upload Module**<br>Upload academic materials in PDF, DOC/DOCX, and PPT/PPTX formats (target: ≥ 80% test-student usability).                                                  | **Implemented** (`UploadNotesPage.jsx`, `NotesPage.jsx`, `NoteViewerPage.jsx`, `backend/routers/notes.py`). Supports multi-file drag-and-drop upload, unit-code tagging, background text extraction (`PyPDF2`, `docx2txt` / `python-docx`, `python-pptx`), `.txt`/`.md`, and automatic DOCX/PPTX-to-PDF conversion where LibreOffice/`docx2pdf` is available (with fallback to `mammoth` HTML rendering or extracted text).                                                                                       | **Format note:** Modern `.pdf`, `.docx`, `.pptx`, `.txt`, and `.md` are fully supported. Legacy binary `.doc` and `.ppt` files are intentionally rejected with guidance to save as `.docx`/`.pptx`/`.pdf`.<br>**Validation:** The ≥ 80% usability target depends on student user-testing feedback.                                                                                       |
| **Objective (ii): AI-Based Summarisation Module**<br>Convert uploaded lecture notes into key points (target: ≥ 85% accuracy confirmation).                                                          | **Implemented** (`SummaryPage.jsx`, `NoteViewerPage.jsx`, `backend/routers/ai.py` `/ai/summary`). Generates structured JSON summaries cached in MongoDB (`summaries` collection), containing `deck_overview`, `summary`, thematic/slide `sections`, `key_points`, `exam_highlights`, `definitions`, and `quick_quiz`, plus copy-to-clipboard and print/PDF export. Summaries also pre-warm in the background right after upload.                                                                                  | Uses Groq LLM (`DEFAULT_MODEL`, default `openai/gpt-oss-20b`) at low temperature (`0.2`) and proportional slide/text sampling (`prepare_note_text_for_ai`) for long documents.<br>**Validation:** The ≥ 85% student-rating metric requires student evaluation surveys.                                                                                                                   |
| **Objective (iii): RAG-Based Conversational Tutor**<br>Answer student questions strictly from uploaded documents and identify questions outside the materials (target: ≥ 85% on 20 test questions). | **Implemented via Grounded Context Injection** (`TutorPage.jsx`, `backend/routers/ai.py` `/ai/tutor`). Streams answers grounded in the selected note's extracted text (`temperature=0.25`) with explicit `STRICT GROUNDING RULES` and `STRICT ANTI-HALLUCINATION RULES` that instruct the tutor to refuse fabricating facts or lessons when notes are missing, empty, or unrelated.                                                                                                                               | **Architectural note:** Retrieval currently loads the active selected note directly from MongoDB and samples up to 3,500 characters (`prepare_note_text_for_ai`), rather than using a separate vector-embedding database (e.g., Chroma/FAISS) for cross-document chunk retrieval.<br>**Validation:** The 20-question ≥ 85% benchmark can now be run directly against the deployed tutor. |
| **Objective (iv): Weak-Topic Identification Model**<br>ML model analysing quiz performance over time to identify weak topic areas (target: ≥ 75% agreement among 5 test students).                  | **Partially Adapted (Telemetry & Mastery Heuristic Implemented)** (`backend/routers/progress.py`, `backend/routers/ai.py`). The system records per-unit study telemetry (`time_spent`, `quiz_completed`, `flashcards_reviewed`, `note_opened`, `ai_practice` in `activity_logs`), computes a **Weekly Learning Score** (`GET /progress/stats`), and passes per-unit mastery counts to the planner. Separate **SM-2 Spaced Repetition** scheduling (`ease_factor`, `interval`) tracks flashcard recall difficulty. | **Architectural note:** Weak-area prioritisation currently uses rule-based telemetry aggregation (low study minutes + fewer completed quizzes/flashcard sessions) rather than a trained supervised ML classifier over per-question quiz scores.<br>**Validation:** ≥ 75% agreement testing with 5 students has not yet been formally logged.                                             |
| **Objective (v): Personalised Study-Planning Module**<br>Weekly study schedule based on exam dates and identified weak areas (target: ≥ 80% realistic/achievable rating).                           | **Implemented** (`StudyPlanPage.jsx`, `backend/routers/ai.py` `/ai/study-plan`, `backend/routers/study_plan.py`). Generates week-by-week and daily task schedules based on upcoming exams (`exams` collection), registered units, study telemetry/mastery, daily hours, and optional custom focus topics or target dates—with per-week AI reasoning and Save-as-PDF print support.                                                                                                                                | Works both with uploaded notes/exams **and** without uploaded notes (using registered units or manually entered focus topics).<br>**Validation:** ≥ 80% student realism confirmation requires user testing.                                                                                                                                                                              |

---

## 3. Proposal Scope Coverage (Section 1.4)

| Scope Requirement                                                   | Status & How It Is Implemented                                                                                                                                                                                                          |
| :------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mobile-first academic assistant**                                 | Responsive Tailwind CSS layout with a persistent mobile bottom navigation bar (`Home`, `Library`, `Upload`, `Plan`, `Tutor`) and mobile-adapted drawers/modals.                                                                         |
| **Central platform to upload, organise & access notes + metadata**  | Units organisation (`/units`), Library filtering (`NotesPage.jsx`), unit topic views (`UnitTopicsPage.jsx`), and MongoDB persistence (`notes`, `units`, `summaries`).                                                                   |
| **Authentication using JWT and `bcrypt` password hashing**          | Implemented in `backend/routers/auth.py` and `backend/utils/auth.py`: passwords hashed with `bcrypt` (72-byte safe handling) and authenticated with `HS256` JWT tokens (`python-jose`), plus case-insensitive email login/registration. |
| **Summarisation with key points, definitions & revision questions** | Returned by `/ai/summary` and rendered in both the Note Viewer side panel and full-screen `SummaryPage.jsx`.                                                                                                                            |
| **Grounded tutor rejecting uncovered questions**                    | `/ai/tutor` enforces strict note-grounding prompts, rejects non-study audio notes, and refuses to invent courses when no note or topic is provided.                                                                                     |

---

## 4. Features Added Beyond the Original Proposal

These capabilities were **not specified in Sections 1.3–1.4 of the proposal**, and were added to strengthen usability, study retention, and reliability for university students:

### A. Progressive Web App (PWA) & 4-Layer Offline Mode

- **Installable App (`manifest.json`, `public/sw.js`, `main.jsx`):** Users can install ElimuPap onto Android/desktop home screens in standalone app mode without a browser bar; the Service Worker caches the app shell (`elimupap-shell-v2`).
- **Automatic Offline Sync (`offlineSync.js`, `OfflineBanner.jsx`, `/ai/offline-bundle`):** Automatically downloads notes, extracted text, cached summaries, units, exams, study plan, due SRS cards, and binary files (`elimupap-files-v1` in Cache Storage) whenever online.
- **Offline Uploads & On-Device Study Tools (`offlineUploads.js`, `offlineExtractor.js`, `offlineAiTools.js`):**
  - Stores offline document uploads and audio recordings in **IndexedDB** (`elimupap_offline_db`) and auto-syncs them when connectivity returns.
  - Extracts text right on the phone for `.txt`/`.md`, `.docx` (`mammoth`), `.pptx` (`jszip`), and text-based `.pdf` (`DecompressionStream`).
  - Generates local heuristic **Summaries, Flashcards, Mind Maps, and Practice Quizzes** offline when no cached cloud summary exists.
- **Offline Action Queue (`offlineCache.js`, `api/axios.js`):** Queues SRS flashcard reviews and study-timer/view activity logs in `localStorage` and flushes them automatically upon reconnection.

### B. Live Audio Lecture Recorder & AI Transcription

- **One-Button Record + Live Transcription (`AudioRecorderModal.jsx`):** Uses browser Web Speech API (`SpeechRecognition`) and automatically falls back on mobile browsers to 4-second `MediaRecorder` chunks streamed every 5 seconds to `/ai/transcribe-chunk` (**Groq `whisper-large-v3`**).
- **Full Audio Save & Editable Transcript (`/ai/transcribe-audio`):** Runs a final `whisper-large-v3` pass over the full recording, saves audio playback alongside text notes, and lets students edit the transcript before saving.
- **Accidental / Non-Study Audio Guard (`classify_study_relevance`):** Uses deterministic classification (`temperature=0.0`) plus client-side heuristics (`detectNonStudyNote`) to detect mic checks, silence, or casual chatter so AI tools do not fabricate lessons from non-academic recordings.

### C. Additional Interactive Study Tools

- **Dedicated Interactive Quiz Mode (`QuizPage.jsx`, `/ai/quiz`):** Configurable quiz length and format (Multiple Choice, Text Answer, or Combined) grounded at `temperature=0.2` with note-cited explanations.
- **Note Flashcards & Global SM-2 Spaced Repetition (`NoteViewerPage.jsx`, `SpacedRepetitionModal.jsx`):** Generates 10-card revision decks per note (`/ai/flashcards`) plus a global SM-2 spaced-repetition scheduler (`/ai/srs/due`, `/ai/srs/review`) with _Again / Hard / Good / Easy_ recall ratings.
- **Mind Maps (`NoteViewerPage.jsx`, `/ai/mindmap`):** Visual concept tree breaking notes into main topic, branches, and sub-points.
- **Handwritten / Photo Note OCR (`UploadNotesPage.jsx`, `/ai/ocr`):** Converts photographed handwritten or printed notes (`.png`, `.jpg`, `.webp`) into formatted Markdown using Groq Vision (`meta-llama/llama-4-scout-17b-16e-instruct`).

### D. Exam Timetable Parser, Countdown & Study Productivity

- **AI Exam Timetable Extraction (`StudyPlanPage.jsx`, `backend/routers/exams.py` `/exams/parse`):** Parses uploaded timetable files (PDF, DOCX, TXT/CSV, or timetable screenshots via Vision AI) and matches them against the student's registered units by unit code, unit name, and year context.
- **Exam Countdown Widget (`ExamCountdownWidget.jsx`):** Displays upcoming exams on the Dashboard with urgency badges (≤ 7 days left).
- **Persistent Global Study Timer (`PomodoroTimer.jsx`):** Floating Pomodoro focus/break timer across all authenticated pages with `localStorage` state persistence across refreshes, audio chime + vibration alerts, and automatic `time_spent` logging to the Weekly Learning Score.
- **Global Instant Search (`GlobalSearchModal.jsx`, `Ctrl+K`, `/api/search`):** Searches across notes (including extracted text snippets), units, quizzes, and flashcards.
- **Tutor Conversation History & Dark/Light Mode:** Persistent multi-session AI tutor history stored in MongoDB (`/ai/tutor/conversations`) and theme switching (`ThemeContext.jsx`).

### E. Backend API Capabilities Implemented (Not Yet Exposed in Dedicated Frontend Pages)

- **Past Paper Question Extractor (`/ai/past-papers/extract`, `/ai/past-papers`):** Vision-based API endpoint to extract numbered questions, marks, topics, and sample answers from past exam paper images.
- **Cross-Unit Knowledge Graph (`/ai/knowledge-graph`):** API endpoint generating a node/edge concept graph connecting a student's notes across units.

---

## 5. Current System Architecture & Tech Stack

| Layer                                        | Technologies Verified in Codebase                                                                                                                                      |
| :------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend**                                 | React 18, Vite, Tailwind CSS, React Router v6, Axios, `mammoth`, `jszip`, `react-markdown`, Browser PWA (`manifest.json` + Service Worker + IndexedDB + Cache Storage) |
| **Backend**                                  | Python FastAPI, Pydantic, PyMongo / Motor, `python-jose` (HS256 JWT), `bcrypt`, `PyPDF2`, `python-docx`, `docx2txt`, `python-pptx`                                     |
| **Database**                                 | MongoDB (`users`, `units`, `notes`, `summaries`, `tutor_conversations`, `exams`, `study_plans`, `srs_flashcards`, `activity_logs`, `past_papers`)                      |
| **AI Services (Groq OpenAI-Compatible API)** | Text/Reasoning: `openai/gpt-oss-20b` • Vision/OCR: `meta-llama/llama-4-scout-17b-16e-instruct` • Speech-to-Text: `whisper-large-v3`                                    |
| **Deployment**                               | Frontend hosted on Vercel • Backend hosted on Render                                                                                                                   |
