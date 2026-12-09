# Handoff Note

- Task ID: hf-account-login-and-project-recommendation
- Status: COMPLETED

## Summary
Implemented Hugging Face account authentication (Access Token + OAuth 2.0 PKCE) and personalized project recommendations on branch `feat/hf-recommendation`:
- Added `hfDomainClassifier.js`, `hfApiClient.js`, `recommendationEngine.js`, and `hfAccountStore.js` adhering strictly to `utils <- service <- store <- windows/views` module boundaries.
- Recorded recent user interactions in Model Galaxy within a rolling time window and combined them with the logged-in user's Hugging Face likes/projects and current Hugging Face trending models for weighted recommendation ranking.
- Built `HfAccountBar`, `HfLoginModal`, left-sidebar recommendation section, and `RecommendationWindow` with clean bilingual (`zh`/`en`) UI containing no recommendation algorithm or logic text.

## Follow-ups
- Optional: configure a production `hfOAuthClientId` in `src/config.js` once a Hugging Face OAuth App is registered for the production callback URL (users can also enter a Client ID in the OAuth tab or sign in immediately with an `hf_...` Access Token).

## Existing Project Constraints
- Preserve current React/WebGL business code under `src/galaxy/`
- Bootstrap each new task through `tools/agentkit/run_task.py` before implementation
- Keep popup behavior, stores, and services aligned with existing module boundaries
