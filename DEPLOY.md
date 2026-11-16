# Deploying Triggers

Written for the move onto Mattingly's own GitHub and Vercel, rather than
Sumeet's personal accounts. Follow it in order. The whole thing is about
twenty minutes, and most of that is waiting for a first build.

---

## Before you start

You need two things that cannot be created for you:

1. Admin or owner on the **Mattingly GitHub organisation**.
2. A **Mattingly team on Vercel**. If one does not exist, create it at
   vercel.com, choose the Pro plan, and invite yourself. A Hobby account will
   technically run this but Vercel's own terms reserve Hobby for personal
   non commercial use, and this is a commercial tool for a firm.

---

## Step 1. The repository

The project is already a git repository with full history. It has never had a
remote, so nothing has ever left the laptop.

Create an **empty private** repository on the Mattingly organisation called
`mattingly-triggers`. Do not let GitHub add a README, a licence or a
`.gitignore`, because the repository already has all three and an initialised
remote will refuse the push.

Then, from the project folder:

```bash
cd ~/Desktop/mattingly-triggers
git remote add origin https://github.com/<mattingly-org>/mattingly-triggers.git
git branch -M main
git push -u origin main
```

Check the push went where you intended before going further:

```bash
git remote -v
```

### What must never be in that repository

`.env.local` holds the Anthropic key and the team password. It is excluded by
`.gitignore` and has never been committed. Confirm it stayed out:

```bash
git ls-files | grep env
```

That should list `.env.example` and nothing else. If `.env.local` appears,
stop, rotate the Anthropic key immediately, and remove the file from history
before the repository is shared with anybody.

---

## Step 2. The Vercel project

In the **Mattingly** Vercel team, not a personal one:

Add New, Project, import `mattingly-triggers` from GitHub. Vercel detects
Next.js on its own. Do not override the build or output settings.

Deploy. The first build takes two to three minutes.

---

## Step 3. Environment variables

Settings, Environment Variables. Add these to **Production** and **Preview**.
There is no development environment on Vercel; local still reads `.env.local`.

| Name | Value | Required |
|---|---|---|
| `TRIGGERS_PASSWORD` | a real password, not `mattingly` | **Yes, before anyone else gets the URL** |
| `ANTHROPIC_API_KEY` | the key from the Mattingly Console organisation | **Yes.** Without it the reading test is off and the company names go back to being read off headlines |
| `CRON_SECRET` | output of `openssl rand -hex 32` | **Yes.** Without it the daily scan endpoint is open to anybody who guesses the path |
| `ABR_GUID` | free, abr.business.gov.au/Tools/WebServices | No, improves the company lookup |
| `PLANNINGALERTS_API_KEY` | free, planningalerts.org.au/api/howto | No, but it is the difference between five live sources and six |

Changing a variable does not redeploy. Deployments, latest, Redeploy.

### About the password

The default is the word `mattingly` and that is correct for a laptop. It is
not correct for a public URL. Set `TRIGGERS_PASSWORD` to something real before
you send the link to anybody. Changing it signs everybody out, which is the
intended behaviour.

Consider turning on Vercel's own Deployment Protection as well, under
Settings, Deployment Protection. That puts a second door in front of the whole
deployment and costs nothing on Pro.

---

## Step 4. The daily scan

`vercel.json` schedules `/api/cron/scan` at **19:00 UTC every day**.

That is **6am in Melbourne during daylight saving** and **5am outside it**.
Vercel crons run on UTC and do not follow Australian daylight saving, so one
schedule cannot hold 6am all year. Nineteen hundred UTC was chosen because it
is always before the working day rather than always at the same clock time.

The cron only exists once the project is deployed. On a laptop nothing runs by
itself, which is the main practical reason to deploy at all.

Check it after the first deploy: Settings, Cron Jobs should list one job. The
first run appears under Logs the following morning.

---

## Step 5. Prove it works

In this order, because each one rules something out.

1. Open the production URL. You should get the sign in screen, not the
   scanner. If you land straight on the scanner, the gate is not running.
2. Try a wrong password. It should be refused.
3. Sign in, press Scan now, let it finish.
4. The report should say reading test items were read in full. If it says the
   reading test is not set up, `ANTHROPIC_API_KEY` did not reach production.
5. Open Summary on a row. You should see the written brief, not raw fields.
6. Press **Prove it is reading live** and check the dates are today's.

---

## Rolling back

Every deployment is kept. Deployments, find the last good one, Promote to
Production. It takes seconds and needs no rebuild.

---

## What is still not wired

Two of the six sources return nothing, and will keep returning nothing after
deployment:

**ASIC published notices** sits behind an AWS WAF challenge that needs a
headless browser. This is the gap that matters most, because distress is the
trigger type we have least coverage of.

**PlanningAlerts** needs a free key. One form, then the variable above.

Both fail visibly on the Sources page rather than silently, which is
deliberate.
