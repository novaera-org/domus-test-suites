{
  "extends": "@playwright/test",
  "testMatch": "**/playwright/journeys/*.journey.ts",
  "use": {
    "baseURL": "https://domustech-app-dev.vercel.app",
    "screenshot": "only-on-failure",
    "video": "retain-on-failure",
    "trace": "on-first-retry"
  },
  "projects": [
    {
      "name": "journeys",
      "testMatch": "**/*.journey.ts"
    }
  ]
}
