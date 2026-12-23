# Mindora AI Backend — REST API Contract

Base URL: `http://localhost:8000/api/v1`

## Response Envelope

**Success**
```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3,
    "hasNext": true,
    "hasPrev": false
  }
}
```

**Error**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": []
  }
}
```

## Authentication Header
All protected endpoints require:
`Authorization: Bearer <accessToken>`

---

## 1. Health
- `GET /health` — Liveness probe
- `GET /health/ready` — Readiness probe (verifies PostgreSQL connectivity)

## 2. Authentication (`/auth`)
- `POST /auth/register` — `{ email, password, fullName, headline?, targetRole? }` → `201` `{ user, tokens }`
- `POST /auth/login` — `{ email, password }` → `200` `{ user, tokens }`
- `POST /auth/refresh` — `{ refreshToken }` → `200` `{ accessToken, refreshToken, expiresIn }`
- `POST /auth/logout` (Auth) — `{ refreshToken? }` → `200`
- `POST /auth/onboarding` (Auth) — `{ roleTitle, experienceLevel, primaryGoals, copilotTone, dailyFocusTargetHours }` → `200` `{ user }`
- `GET /auth/me` (Auth) → `200` `{ user }`

## 3. Users (`/users`, Auth)
- `GET /users/profile`
- `PATCH /users/profile` — `{ fullName?, avatarUrl?, headline?, bio?, careerStage?, targetRole?, skills?, timezone? }`
- `PATCH /users/password` — `{ currentPassword, newPassword }`
- `GET /users` (Admin) — Paginated user list
- `PATCH /users/:id` (Admin) — `{ role?, isActive?, dailyAiLimit?, monthlyTokenLimit? }`

## 4. Projects (`/projects`, Auth)
- `GET /projects?page=1&limit=20&status=ACTIVE&search=`
- `POST /projects` — `{ name, description?, color?, status?, dueDate? }`
- `GET /projects/:id`
- `PATCH /projects/:id`
- `DELETE /projects/:id`

## 5. Tasks (`/tasks`, Auth)
- `GET /tasks?page=1&limit=20&status=&priority=&projectId=&goalId=&search=`
- `POST /tasks` — `{ title, description?, status?, priority?, projectId?, goalId?, dueDate?, estimatedMinutes?, tags? }`
- `GET /tasks/:id`
- `PATCH /tasks/:id`
- `DELETE /tasks/:id`

## 6. Goals & Milestones (`/goals`, Auth)
- `GET /goals?page=1&limit=20&category=&status=`
- `POST /goals` — `{ title, description?, category?, status?, targetDate?, progress? }`
- `POST /goals/ai-plan` — `{ title, description?, category?, targetDate?, weeklyHoursAvailable?, createGoalWithMilestones? }`
- `GET /goals/:id`
- `PATCH /goals/:id`
- `DELETE /goals/:id`
- `POST /goals/:id/milestones` — `{ title, description?, dueDate?, orderIndex? }`
- `PATCH /goals/:id/milestones/:milestoneId` — `{ title?, description?, dueDate?, orderIndex?, isCompleted? }`
- `DELETE /goals/:id/milestones/:milestoneId`

## 7. AI Copilot (`/copilot`, Auth)
- `GET /copilot/sessions`
- `POST /copilot/sessions` — `{ title? }`
- `GET /copilot/sessions/:sessionId`
- `DELETE /copilot/sessions/:sessionId`
- `POST /copilot/chat` — `{ sessionId?, message, stream?: boolean, proposedAction?: { tool, args } }`
  - When `stream: true`, responds with `text/event-stream` (`event: session`, `event: action`, `event: delta`, `event: done`).
- `POST /copilot/actions` — `{ tool: "create_task" | "update_task_status" | "create_goal" | "create_project", args, sessionId? }`

## 8. Resumes & Job Matching (`/resumes`, Auth)
- `GET /resumes`
- `POST /resumes` — `{ title, rawText, fileName?, mimeType? }`
- `GET /resumes/:id`
- `DELETE /resumes/:id`
- `POST /resumes/:id/analyze` — Generates ATS score and structured resume analysis
- `POST /resumes/:id/match-job` — `{ jobTitle, company?, jobDescription }`

## 9. AI Mock Interviews (`/interviews`, Auth)
- `GET /interviews`
- `POST /interviews` — `{ jobRole, company?, difficulty?, focusAreas?, totalQuestions? }`
- `GET /interviews/:id`
- `POST /interviews/:id/answer` — `{ turnId?, answer, totalQuestions? }`
- `POST /interviews/:id/complete`

## 10. Documents, Embeddings & RAG (`/documents`, Auth)
- `GET /documents`
- `POST /documents/upload` — `multipart/form-data` (`file`: `.pdf`, `.txt`, `.md`, `.json`, `.csv`, optional `title`)
- `POST /documents/text` — `{ title, content, fileName? }`
- `POST /documents/query` — `{ question, documentIds?, topK? }` → returns `{ answer, citations[] }`
- `GET /documents/:id`
- `DELETE /documents/:id`

## 11. Study Decks, Flashcards & Quizzes (`/study`, Auth)
- `GET /study/progress`
- `GET /study/decks`
- `POST /study/decks` — `{ title, description?, topic }`
- `GET /study/decks/:id`
- `POST /study/decks/:id/flashcards` — `{ front, back, difficulty? }`
- `POST /study/decks/:id/generate-flashcards` — `{ count?, sourceNotes? }`
- `POST /study/flashcards/:flashcardId/review` — `{ quality: 0..5 }` (SM-2 spaced repetition)
- `POST /study/quizzes/generate` — `{ deckId?, title?, topic, questionCount? }`
- `POST /study/quizzes/:quizId/attempt` — `{ answers: [{ questionIndex, selectedIndex }] }`

## 12. Productivity Analytics (`/analytics`, Auth)
- `GET /analytics/overview?days=30`

## 13. AI Content Studio (`/content`, Auth)
- `GET /content?contentType=`
- `POST /content/generate` — `{ contentType, title, prompt, tone? }`
- `DELETE /content/:id`

## 14. Workflows & Background Jobs (`/workflows`, Auth)
- `GET /workflows`
- `POST /workflows` — `{ name, description?, triggerType?, steps, isActive? }`
- `PATCH /workflows/:id`
- `DELETE /workflows/:id`
- `POST /workflows/:id/trigger` → `202` `{ job }`
- `GET /workflows/jobs`
- `POST /workflows/jobs` — `{ jobType, payload?, maxAttempts? }` → `202` `{ job }`
- `GET /workflows/jobs/:jobId`

## 15. AI Usage & Quotas (`/usage`, Auth)
- `GET /usage/summary`
- `GET /usage/logs`

## 16. Notifications (`/notifications`, Auth)
- `GET /notifications?unreadOnly=true|false`
- `PATCH /notifications/read-all`
- `PATCH /notifications/:id/read`
