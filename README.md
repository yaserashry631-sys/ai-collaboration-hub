AI Collaboration Hub

Multi-Agent AI Collaboration Platform

Version: 0.2
Status: Active Development

AI Collaboration Hub is a multi-agent platform designed to connect multiple AI models through a shared task-processing environment.

The platform enables different AI providers to contribute to a common task using specialized roles, including research, analysis, development, and review.

Core Features

- Multi-provider AI integration.
- Collaborative task execution.
- Specialized AI agent roles.
- Background task processing.
- Real-time communication infrastructure.
- Persistent task history.
- Provider configuration monitoring.
- Custom OpenAI-compatible API support.

Supported AI Providers

Provider| Model
OpenAI| GPT-4o-mini
Anthropic| Claude 3.5 Haiku
Google| Gemini 2.0 Flash
DeepSeek| DeepSeek Chat
Moonshot| Kimi
Alibaba Cloud| Qwen Plus
Custom| Configurable

Agent Architecture

The system defines four specialized roles:

1. Researcher – gathers relevant information.
2. Analyst – evaluates information and compares options.
3. Developer – produces practical solutions.
4. Reviewer – checks results and identifies potential errors.

Technology Stack

- Node.js 20+
- Express.js
- Socket.IO
- PostgreSQL
- Redis
- BullMQ
- OpenAI SDK
- Anthropic SDK
- Google Generative AI SDK

Project Structure

ai-collaboration-hub/
│
├── public/
│   └── index.html
│
├── .env.example
├── .gitignore
├── package.json
├── server.js
├── worker.js
└── README.md

Installation

Requirements

- Node.js 20 or newer.
- PostgreSQL.
- Redis.
- API keys for the AI providers you want to use.

Setup

Clone the repository:

git clone https://github.com/yaserashry631-sys/ai-collaboration-hub.git

Enter the project directory:

cd ai-collaboration-hub

Install dependencies:

npm install

Create your local environment configuration using ".env.example" as a reference.

Configure the required database, Redis connection, and provider credentials.

Environment Variables

The application requires:

PORT=3000

DATABASE_URL=
REDIS_URL=

OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
DEEPSEEK_API_KEY=
KIMI_API_KEY=
QWEN_API_KEY=

CUSTOM_API_KEY=
CUSTOM_BASE_URL=
CUSTOM_MODEL=

Never publish real API keys or private credentials.

Running the Application

Start the web server:

npm start

Start the background worker in a separate terminal:

npm run worker

The default server port is 3000.

API Endpoints

Method| Endpoint| Purpose
GET| "/api/health"| Service health
GET| "/api/providers"| Provider configuration
GET| "/api/tasks"| List recent tasks
GET| "/api/tasks/:id"| Retrieve task details
POST| "/api/tasks"| Submit a new task

Development Roadmap

Version 0.2

- Multi-provider integration.
- Background task execution.
- Specialized agent roles.
- Database-backed task history.
- API infrastructure.
- Project documentation.

Future Development

- Fully synchronized collaboration interface.
- Improved real-time agent communication.
- Advanced task orchestration.
- Collaborative review and evaluation.
- Enhanced monitoring and error handling.

Security

- API credentials remain on the server.
- Environment files must not be committed.
- Optional application access-token protection.
- Server-side provider configuration.

License

Private development project.

---

AI Collaboration Hub — Building a collaborative AI ecosystem.
