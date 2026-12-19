# Launch the public discovery demo

## 1. Get the decisions only you can make

1. Ask the Music Academy for written permission to fetch, cache and display factual programme entries with attribution and a link. Agree a refresh interval and correction contact. Check [robots.txt](https://musicacademymadras.in/robots.txt) and the [programme](https://musicacademymadras.in/100th-annual-concerts-2026/) before enabling. Record the approval privately with its date, scope and expiry. Leave the connector off if declined. The code has no publisher bypass.
2. Choose an AWS staging account, spending limit and owner. Set a budget alert in Billing. Review the proposed changes and costs including CloudWatch, DynamoDB recovery, Lambda, API Gateway, Amplify and the deployment bucket. The default region is Mumbai. Use a short-lived deployment role with permission to manage this CloudFormation stack and its IAM resources.
3. Authorize AWS CLI login on your own computer. Never paste secrets into chat, Git or the public environment. Confirm the account and region before deploying.

## 2. Deploy from PowerShell

Run in the repository root. The script uses Node 24, AWS CLI v2 and AWS SAM CLI. Use a fresh stack name to demonstrate the empty table. Replace the profile with your actual deployment profile. Skip the SSO command if already authenticated through another approved method.

```powershell
$env:AWS_PROFILE='sabhahop-staging'
aws sso login --profile $env:AWS_PROFILE
aws sts get-caller-identity
npm ci
npm run check
npm test
./infra/deploy.ps1 -Stack sabhahop-staging
```

The script builds the Lambda bundles and web app, validates SAM, packages the code and asks you to inspect the change set. It prints the API origin and initial event count. Expect zero for a fresh table. A rejected change set creates no working app. The importer has no public invocation route. Both source access and scheduling default to off.

Once reuse permission is recorded, run the following. Keep the schedule off during the proof.

```powershell
./infra/deploy.ps1 -Stack sabhahop-staging -PermissionRecorded -Proof
```

The script invokes Lambda twice, checks the API against both run IDs, compares event identities and exercises the December 26 pin and repair. Save the terminal output and CloudWatch request ID for your recording. Run results are under `.local`. A site layout change or a denied fetch should stop the proof. Review the source and logs before retrying. A missing listing requires manual review. Do not seed DynamoDB with fixtures.

For a permissioned **local** fetch instead, run `$env:ACADEMY_ALLOWED='yes'` then `npm run import`. Select Published programme and refresh. To run only the read-only parser check against a permitted private HTML capture, put it in `.local/academy.html` and run `node --import tsx tests/fixture.ts`. This command never saves catalogue records.

## 3. Connect Amplify

1. In Amplify Hosting choose **Create new app**, connect GitHub and authorize access to this repository and branch. Keep the project root as the build root. The repository includes amplify.yml.
2. Use Node 24 in the build environment. Set VITE_API_URL to the exact Endpoint output, without a trailing slash or an added /api. Leave VITE_DEMO unset. Public build variables are visible in the browser.
3. Deploy the branch and copy its exact HTTPS origin. Configure the API to accept that origin. Substitute the actual value below. Add -Schedule only if twice-daily fetching was approved.

```powershell
./infra/deploy.ps1 -Stack sabhahop-staging -Origin https://main.example.amplifyapp.com -PermissionRecorded -Schedule
```

Every deployment explicitly sets the origin, permission switch and schedule. Include all intended switches on each run. For a custom domain, verify DNS and update the origin again. Check the site signed out. Confirm source attribution, last checked time and organizer links. Verify a published listing cannot open checkout.

## 4. Monitor and roll back

* Check the ImportErrors alarm in CloudWatch and connect an SNS notification destination you control. Review the run records in DynamoDB. A stale flag means the previous programme is retained. Investigate before continuing automated imports.
* To stop fetching, redeploy with the same origin and neither permission nor schedule flag. If display permission ends, unpublish the hosted app and restrict the API while removing the records according to the agreement. Disabling fetch preserves the last snapshot.
* Roll back the app in Amplify and redeploy the last known good SAM revision. Before removing a stack, export any required history and confirm the account and stack. Deleting this staging stack may remove its table. Review Amplify, logs and artifact storage separately for residual costs.

See [AWS SAM deployment guidance](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-deploying.html). The template deploys discovery and planning only. Do not expose the local dev server as a public ticket service.
