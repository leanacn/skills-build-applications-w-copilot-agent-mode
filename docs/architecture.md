# OctoFit Tracker architecture

OctoFit Tracker is a three-tier application for a school fitness program. The starter code includes API contracts and intentionally incomplete implementation points so you can use GitHub Copilot agent mode in a test-driven loop.

![Three-tier OctoFit architecture](../.github/images/octofit-architecture.svg)

## Tier boundaries

- **Presentation tier**: React 19, Vite, React Router, Bootstrap, and a shared API client in `octofit-tracker/frontend/src`.
- **Logic tier**: Express and TypeScript routes/services in `octofit-tracker/backend/src` expose `/api/*` behavior on port `8000`.
- **Data tier**: Mongoose models and seed data in `octofit-tracker/backend/src/models` and `src/scripts/seed.ts` persist to MongoDB on port `27017`.

## Ports and environment rules

- MongoDB: `27017`
- Express API: `8000`
- Vite frontend: `5173`
- The browser calls relative `/api` paths. Vite proxies them to `http://localhost:8000`, so the unauthenticated API port stays private in Codespaces. `VITE_API_BASE_URL` can override the base URL.

## API contract

| Capability | Method and path | Expected behavior |
| --- | --- | --- |
| Activity tracking | `GET /api/activities`, `POST /api/activities` | List and create valid activity records. POST accepts `userId`, `teamId`, `type`, and `minutes`; `userId` and `teamId` must be well-formed IDs for an existing user and team; otherwise respond with a deliberate 4xx (never a 500 from a cast error). A created activity stores the submitted `user`, `team`, `type`, and `minutes` plus computed `points` and `occurredAt`. |
| Teams | `GET /api/teams`, `POST /api/teams` | List and create teams with members. Created and listed teams keep the submitted `name` and `mascot`. Reject a team without a name with `400`. |
| Leaderboard | `GET /api/leaderboard` | Return teams ordered by the sum of their activity points, highest first. Each entry has `teamName`, `totalPoints`, and a 1-based `rank`. |
| Workout suggestions | `GET /api/workouts/suggestions/:userEmail` | Recommend workouts from recent activity patterns for the matching seeded user's email address. The first suggestion's `focus` matches that user's goal or recent activity, with a `reason` explaining why. An email with no matching user returns a deliberate 4xx (for example, `404`). |

## Implementation decisions

Implement from the data tier upward, keeping persistence, API behavior, and presentation concerns in their respective tiers.

- Presentation tier decision: Keep React pages focused on rendering and user interaction; use the shared API client for relative `/api` requests and provide accessible loading, empty, and error states.
- Logic tier decision: Implement the documented behavior in Express routes/services, validate request data and referenced records, and return deliberate 4xx responses for invalid input instead of leaking cast errors as 500s.
- Data tier decision: Make Mongoose schemas enforce the contract's required fields and relationships, and keep seed records valid and consistent with the API's user, team, activity, and workout data.
- Activity tracking approach: Validate `userId` and `teamId` format and existence before creating an activity; persist the user/team references, type, and minutes, and calculate points and `occurredAt` in the logic tier.
- Team management approach: Require a name, preserve the submitted name and mascot, and represent members with user references; list and create teams through the API.
- Leaderboard approach: Aggregate persisted activity points by team, sort highest total first, and assign 1-based ranks in the API response.
- Workout suggestions approach: Find the user by email, use their goal and recent activity to select and explain the first suggestion, and return a deliberate 4xx when no user matches.

## Test plan

Run data tests first, then API tests, then frontend tests; run both builds after the contract suites pass. The following baseline was observed before implementation:

- Data-tier command: `npm run test:data --prefix octofit-tracker/backend` — 4 failed, 1 passed. The user, team, activity, and workout schemas do not currently report the required-field validation errors expected by the contract.
- API command: `npm run test:api --prefix octofit-tracker/backend` — 4 failed. Invalid activity and team requests return 501 instead of 400, the leaderboard omits expected ranked totals, and workout suggestions do not match the user's expected activity focus.
- Frontend command: `npm test --prefix octofit-tracker/frontend` — 15 failed. Failures cover API-backed activity/team/leaderboard/suggestion rendering and loading, empty, and error states; an expected mocked API call was not made.
- Backend build command: `npm run build --prefix octofit-tracker/backend` — not run yet; run after backend changes to check TypeScript compilation.
- Frontend build command: `npm run build --prefix octofit-tracker/frontend` — not run yet; run after frontend changes to check TypeScript compilation and Vite production bundling.
