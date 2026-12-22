# AI Code Writer

Full-stack **AI Code Writer** web app with **Generate Code**, **Fix Code**, and **Explain Code** modes, supporting **English**, **Hindi**, and **Hinglish**, and orchestrated across **3 independent LLM providers**:

1. **OpenAI API** — Primary Code Generator
2. **Google Gemini API** — Code Reviewer
3. **Anthropic Claude API** — Code Optimizer & Explainer

## Features

- **3 Core Modes**: Generate Code, Fix Code (with optional error message & file upload), and Explain Code
- **17+ Languages**: Python, JavaScript, TypeScript, Java, C, C++, C#, PHP, HTML, CSS, SQL, Kotlin, Swift, Go, Rust, Ruby, Dart
- **Admin Panel**:
  - Enable/disable each provider independently
  - Change model IDs
  - Store/replace/clear API keys securely on the backend (keys are masked in the UI and never exposed to the frontend)
  - Select primary & fallback providers
  - Reorder model execution stages
  - Smart cost optimization (skip secondary models for simple prompts)
  - Monitor requests, token usage, estimated costs, and latency
- **Backend Reliability & Security**:
  - Timeout + retry handling with graceful fallback
  - In-memory rate limiting per IP
  - Honest disclaimer (never claims code was executed or tested unless actually run)
  - Works out of the box in **Demo Mode** if no API keys are added yet

## Quick Start

```bash
npm install
cp .env.example .env
# (Optional) Add OPENAI_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY to .env
# or configure them securely inside the Admin Panel UI.
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`

### Production Build

```bash
npm run build
npm start
```
