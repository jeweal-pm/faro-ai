# Diamond catalog routing

- Reused the product discovery cue check in the compact prompt gate so `diamond` reaches GIS product search before prompt suggestions.
- Suppressed unrelated module suggestions when an explicit product query returns no verified catalog matches.
- Added a regression check for bare `diamond` routing and non-shopping questions.
- Rebuilt and restarted the FaroAI AI service after the focused test passed.
