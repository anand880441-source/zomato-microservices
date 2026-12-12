# Deploying Zomato Microservices on Render (Free Tier)

This guide takes the project from your local machine to a public deployment on
Render's free plan. It is written for a first deployment: every dashboard click
and every copied value is explained.

All four Node.js services run on Render in **Singapore**. The databases and
message broker run on free managed services:

| Part | Provider | Free resource |
|---|---|---|
| Web services (4) | Render | Free web services, Singapore region |
| PostgreSQL | Neon | Free project, AWS Singapore |
| MongoDB (restaurants) | MongoDB Atlas | M0 free cluster, AWS Singapore |
| MongoDB (delivery) | MongoDB Atlas | Same M0 cluster, separate database |
| RabbitMQ | CloudAMQP | Little Lemur free instance, AWS Singapore |

We deliberately do **not** use Render's free PostgreSQL because it expires 30
days after creation. Neon does not expire.

---

## Contents

1. [Architecture](#1-architecture)
2. [Free-tier limits to understand first](#2-free-tier-limits-to-understand-first)
3. [Create the CloudAMQP RabbitMQ instance](#3-create-the-cloudamqp-rabbitmq-instance)
4. [Create the MongoDB Atlas cluster](#4-create-the-mongodb-atlas-cluster)
5. [Create the Neon PostgreSQL database](#5-create-the-neon-postgresql-database)
6. [Prepare and push the repository](#6-prepare-and-push-the-repository)
7. [Create the Render Blueprint](#7-create-the-render-blueprint)
8. [Verify the deployment](#8-verify-the-deployment)
9. [Run the end-to-end test on Render](#9-run-the-end-to-end-test-on-render)
10. [Updating the deployment](#10-updating-the-deployment)
11. [Free-tier operations and costs](#11-free-tier-operations-and-costs)
12. [Security notes](#12-security-notes)
13. [Troubleshooting](#13-troubleshooting)
14. [Environment variable map](#14-environment-variable-map)
15. [Cleanup](#15-cleanup)

---

## 1. Architecture

```
Client (curl/Postman/browser)
        |
        | HTTPS
        v
+-------------------------------+       public HTTPS       +----------------------+
| Render: zomato-gateway        | ------------------------> | zomato-user-order    |
| /api/auth, /api/orders        |                           | Neon PostgreSQL      |
| /api/restaurants, /api/food   | ------------------------> +----------------------+
| /api/delivery                 |                                    |
+-------------------------------+                                    | HTTPS
        |                                                          v
        | public HTTPS                                  +----------------------+
        +---------------------------------------------> | zomato-restaurant    |
        |                                               | MongoDB Atlas        |
        |                                               +----------------------+
        | public HTTPS
        v
+-------------------------------+   RabbitMQ events   +----------------------+
| zomato-delivery-partner       | <------------------> | CloudAMQP (RabbitMQ) |
| MongoDB Atlas                 |                      +----------------------+
+-------------------------------+                                ^
                                                                 |
                                      zomato-user-order <--------+
                                      (status events)
```

Render free web services **cannot receive private network traffic**, so the
services talk to each other over their public `onrender.com` HTTPS URLs. The
Blueprint wires these URLs automatically; you never paste them.

---

## 2. Free-tier limits to understand first

Read this before deploying so nothing looks broken later.

### Services sleep

- A free Render web service sleeps after **15 minutes without inbound traffic**.
- The next request takes **about one minute** to wake it.
- While a service sleeps, it uses **no instance hours**.
- Databases are external, so data is not lost when a service sleeps.

Because each request can trigger a chain of cold starts, always warm up all
four services before a demo. See [section 11](#11-free-tier-operations-and-costs).

### 750 instance hours per month

Render gives each workspace **750 free instance hours per calendar month**.
Hours are counted per running service:

| Running services | Hours consumed per real hour |
|---|---|
| 1 | 1 |
| 4 | 4 |

If all four services stayed awake 24/7 for a 31-day month, that would be about
2,976 instance hours, far above 750. Render would suspend your free services
until the next month.

With normal use (services sleep when unused), you will stay well below the
limit. Do **not** use an uptime pinger to keep the services awake.

### Other limits

- Free services have an ephemeral filesystem. This project stores nothing on
  disk, so this does not matter.
- Free services have no shell/SSH access. Use the Render **Logs** tab.
- Render may restart a free service at any time. The RabbitMQ reconnect logic
  handles this.
- Render may suspend a free service that makes an unusually high volume of
  outbound requests. This project's traffic is tiny, but do not run load tests
  against the free deployment.
- CloudAMQP Little Lemur: 20 connections, 1 million messages/month. This project
  uses 3 connections (one per backend service).
- Neon free: 1 GB storage and 100 compute hours per month. It scales to zero
  after 5 minutes of inactivity.
- MongoDB Atlas M0: 512 MB storage.

---

## 3. Create the CloudAMQP RabbitMQ instance

The RabbitMQ URL currently in your local `.env` files has been exposed. Create
a **new** instance for the deployment, then delete the old one.

1. Go to <https://www.cloudamqp.com/> and sign up / log in.
2. Click **Create New Instance**.
3. Fill in:
   - **Name**: `zomato-rabbitmq`
   - **Plan**: **Little Lemur (Free)**
   - **Cloud provider**: **Amazon Web Services**
   - **Region**: **AP SouthEast 1 (Singapore)**
   - **Tags**: optional
4. Click **Create Instance**.
5. Open the instance and find the **AMQP URL**. It looks like:

   ```
   amqps://username:password@hostname/vhost
   ```

   Copy the **entire URL**. This is your `RABBITMQ_URL`.

Keep this value somewhere safe until you paste it into Render. You will paste
the same URL three times (user-order, restaurant, delivery).

Notes:

- Use the `amqps://` URL (TLS), not `amqp://`.
- If your password contains characters such as `@`, `:`, `/`, or `#`, use the
  URL exactly as CloudAMQP shows it; do not rebuild it by hand.
- Free instances that receive no messages for two months are deleted after a
  warning email. Your deployment sends messages during normal use, so this is
  only a concern for an abandoned project.
- After the new deployment works, delete the old CloudAMQP instance whose
  credentials were stored in the local `.env` files.

---

## 4. Create the MongoDB Atlas cluster

1. Go to <https://www.mongodb.com/cloud/atlas> and sign up / log in.
2. Create a project called `zomato`.
3. Click **Create** to build a cluster:
   - **M0 Free** is preselected.
   - **Provider**: **AWS**.
   - **Region**: **Singapore (ap-southeast-1)**.
   - **Name**: `ZomatoCluster`.
   - Click **Create Deployment**.
4. Create a database user:
   - Username: for example `zomato_app`
   - Password: use **Generate Secure Password** and save it.
   - This user is separate from your Atlas login.
5. Add a network access entry:
   - Go to **Network Access** -> **Add IP Address**.
   - Choose **Allow access from anywhere** (`0.0.0.0/0`).
   - Confirm.
   - Render free services have dynamic outbound IP addresses, so an allowlist
     with fixed IPs is not possible on the free plan.
6. Get the connection string:
   - Go to **Database** -> **Clusters** -> **Connect**.
   - Choose **Drivers** -> **Node.js**.
   - Copy the `mongodb+srv://...` string.

The copied string looks like:

```
mongodb+srv://zomato_app:<db_password>@zomatocluster.xxxxx.mongodb.net/?retryWrites=true&w=majority
```

Create **two** URLs from it:

For the restaurant service:

```
mongodb+srv://zomato_app:<db_password>@zomatocluster.xxxxx.mongodb.net/zomato_restaurants?retryWrites=true&w=majority
```

For the delivery service:

```
mongodb+srv://zomato_app:<db_password>@zomatocluster.xxxxx.mongodb.net/zomato_delivery?retryWrites=true&w=majority
```

Replace `<db_password>` with the database user's password.

If the password contains special characters, percent-encode them:

| Character | Encoded |
|---|---|
| `@` | `%40` |
| `:` | `%3A` |
| `/` | `%2F` |
| `#` | `%23` |
| `?` | `%3F` |
| `&` | `%26` |
| `%` | `%25` |

Example: password `p@ss:word` becomes `p%40ss%3Aword`.

Collections and indexes are created automatically by Mongoose on first use.
This same cluster hosts both databases; they are isolated by database name.

---

## 5. Create the Neon PostgreSQL database

1. Go to <https://neon.com/> and sign up / log in.
2. Click **New Project**.
3. Fill in:
   - **Name**: `zomato-users`
   - **Postgres version**: keep the default.
   - **Region**: **AWS Asia Pacific (Singapore)** (`aws-ap-southeast-1`).
4. Click **Create Project**.
5. On the project dashboard, click **Connect**.
6. Choose:
   - **Branch**: `main` (or the default)
   - **Database**: `neondb` (or create a database named `zomato_users`)
   - **Role**: the default role
   - Enable **Connection pooling** if the option is shown.
7. Copy the connection string. It looks like:

   ```
   postgresql://user:password@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```

   This is your `DATABASE_URL`. Keep the `sslmode=require` part.

Notes:

- The `-pooler` hostname is recommended for serverless-style workloads.
- The application creates the `users` and `orders` tables on startup.
- Neon scales to zero after 5 minutes of inactivity. The first query after idle
  may take a moment; the application retries the initial connection.
- If you create a database named `zomato_users`, put that name in the URL path
  instead of `neondb`.

---

## 6. Prepare and push the repository

Deployment is triggered from a GitHub repository. The project is currently not
a Git repository, so create one and push it.

### 6.1 Check that secrets will not be committed

From the project root:

```powershell
git init
git add .
git status --short
```

Look at the list of files. You should **not** see any `.env` file. The root
`.gitignore` excludes `.env` and `node_modules`.

If an `.env` file appears, stop and add this to the root `.gitignore`:

```
.env
**/.env
node_modules
**/node_modules
*.log
```

Then run `git rm --cached <path-to-env-file>` before committing.

### 6.2 Commit

```powershell
git config user.name "Your Name"
git config user.email "you@example.com"
git commit -m "Prepare microservices for Render deployment"
git branch -M main
```

The `git config` commands are only needed if Git does not already know your
name and email.

### 6.3 Create the GitHub repository

1. Go to <https://github.com/new>.
2. Repository name: `zomato-microservices`.
3. Choose **Public** (easier) or **Private**.
4. Do **not** add a README, `.gitignore`, or license; the project already has
   these files.
5. Click **Create repository**.

### 6.4 Push

Copy the repository URL from GitHub and run:

```powershell
git remote add origin https://github.com/<your-username>/zomato-microservices.git
git push -u origin main
```

If Git asks for credentials, use a GitHub Personal Access Token as the password,
or sign in through Git Credential Manager.

### 6.5 Review render.yaml (optional)

`render.yaml` at the project root defines everything Render needs:

- 4 free web services in Singapore
- Node.js 22
- build command `npm ci`, start command `npm start`
- health check `/health`
- generated JWT secrets and internal API key
- automatic service URL wiring

The service names are:

| Service | Purpose |
|---|---|
| `zomato-gateway` | Public entry point |
| `zomato-user-order` | Users, login, orders |
| `zomato-restaurant` | Restaurants, foods, order validation |
| `zomato-delivery-partner` | Partners and delivery assignments |

If a name is unavailable, Render will show a conflict or create a different
subdomain. The internal URLs are generated from the actual service values, so
no code changes are needed either way.

---

## 7. Create the Render Blueprint

1. Go to <https://dashboard.render.com/> and sign up / log in with GitHub.
2. Allow Render to access your GitHub account. If the repository is private,
   grant access to it.
3. In the Render dashboard, click **New +** -> **Blueprint**.
4. Connect the `zomato-microservices` repository.
5. Render detects `render.yaml`. Keep:
   - **Blueprint name**: `zomato`
   - **Branch**: `main`
   - **Blueprint Path**: `render.yaml`
6. Click **Review** / **Apply**.

Render now shows the resources it will create and asks for the values marked
`sync: false` in `render.yaml`.

### 7.1 Values to enter

You will be prompted for **six** secret values. Paste them exactly.

| Service | Variable | Value to paste |
|---|---|---|
| `zomato-user-order` | `DATABASE_URL` | Neon pooled connection string from section 5 |
| `zomato-user-order` | `RABBITMQ_URL` | CloudAMQP `amqps://` URL from section 3 |
| `zomato-restaurant` | `MONGO_URI` | Atlas `zomato_restaurants` URL from section 4 |
| `zomato-restaurant` | `RABBITMQ_URL` | The same CloudAMQP URL |
| `zomato-delivery-partner` | `MONGO_URI` | Atlas `zomato_delivery` URL from section 4 |
| `zomato-delivery-partner` | `RABBITMQ_URL` | The same CloudAMQP URL |

Do **not** enter values for `JWT_SECRET` or `INTERNAL_API_KEY`; Render
generates them. The gateway has no secret prompts.

Notes:

- Render prompts for `sync: false` values only during the initial Blueprint
  creation. If you make a mistake later, edit the value in the service's
  **Environment** tab and redeploy.
- The two JWT secrets are generated separately. User tokens and partner tokens
  are intentionally signed with different keys.
- `INTERNAL_API_KEY` is generated once in a shared environment group and given
  to both `zomato-user-order` and `zomato-restaurant`.
- Region and plan come from `render.yaml`; you do not choose them here. The
  region cannot be changed after creation.

7. Click **Deploy Blueprint** (the button text may be **Apply**).

Render builds and deploys all four services. This takes a few minutes. Open
each service's **Logs** tab during the first deploy.

A healthy deploy shows:

```
PostgreSQL connected
PostgreSQL tables ready
User & Order Service running on port 10000
User Order Service connected to RabbitMQ
```

For MongoDB services:

```
MongoDB connected successfully!
Restaurant Service running on port 10000
Restaurant Service connected to RabbitMQ
```

If a service fails its health check, see [Troubleshooting](#13-troubleshooting).

---

## 8. Verify the deployment

1. In the Render dashboard, open each of the four services and copy its public
   URL. They will look like:

   ```
   https://zomato-gateway.onrender.com
   https://zomato-user-order.onrender.com
   https://zomato-restaurant.onrender.com
   https://zomato-delivery-partner.onrender.com
   ```

2. Save the gateway URL in PowerShell:

   ```powershell
   $gateway = "https://zomato-gateway.onrender.com"
   ```

3. Check the gateway health endpoint:

   ```powershell
   curl.exe "$gateway/health"
   ```

   Expected:

   ```json
   {"service":"api-gateway","status":"OK"}
   ```

   The first request may take about a minute while Render wakes the service.

4. Warm up the three backend services (replace the hostnames with your actual
   URLs):

   ```powershell
   curl.exe "https://zomato-user-order.onrender.com/health"
   curl.exe "https://zomato-restaurant.onrender.com/health"
   curl.exe "https://zomato-delivery-partner.onrender.com/health"
   ```

5. Check the gateway again:

   ```powershell
   curl.exe "$gateway/health"
   ```

All four should return `status: OK`. Keep this terminal open for the E2E test.

---

## 9. Run the end-to-end test on Render

The repository includes a smoke test that exercises the full flow:
customer registration and login, restaurant and food creation, order placement,
delivery assignment, accept/pickup/deliver, and the final order status.

1. Wake all four services first (see [section 8](#8-verify-the-deployment)).
2. From the project root, run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\e2e-smoke-test.ps1 `
  -Gateway "https://zomato-gateway.onrender.com" `
  -RestaurantServiceUrl "https://zomato-restaurant.onrender.com"
```

Replace the two URLs with the actual URLs shown in your Render dashboard.

Expected output ends with:

```
SUCCESS: order <id> reached DELIVERED
SUCCESS: internal validation returned 401 without a valid key
SMOKE TEST PASSED
```

What the script checks:

- The customer can register, log in, and receive a JWT.
- The restaurant and food endpoints work through the gateway.
- Placing an order validates the items with the restaurant service using the
  internal API key.
- The `ORDER_PLACED` event creates an available delivery assignment.
- Accept, pickup, and deliver update the assignment.
- The delivery status events move the order to `DELIVERED`.
- The internal validation endpoint rejects requests with no key or a wrong key
  with `401`.

The script uses `Invoke-RestMethod` and generates unique emails and
registration IDs, so it is safe to run repeatedly. It is the same script used
for local verification; see [README section 9](README.md#9-end-to-end-smoke-test-powershell).

If a request fails while a service is waking up, wait for its `/health` URL to
respond, then run the script again. Render's first cold start can take about a
minute; the script allows up to 120 seconds per request.

The gateway does not expose `/internal` routes, so the internal validation check
uses the restaurant service URL directly. `zomato-user-order` sends the correct
key automatically for real orders.

---

## 10. Updating the deployment

- **Code changes**: commit and push to `main`. Render redeploys affected
  services. `buildFilter` in `render.yaml` limits builds to the service whose
  directory changed (and all services rebuild when `render.yaml` changes).
- **Secret changes**: edit the variable in the Render dashboard under the
  service's **Environment** tab, save, and let Render redeploy.
- **Blueprint changes**: update `render.yaml`, push, and let Render sync. If it
  does not sync automatically, open the Blueprint page and click **Sync**.
- **Automated secret prompts**: `sync: false` values are only prompted during
  the first Blueprint creation. After that, use the dashboard.

---

## 11. Free-tier operations and costs

### Before a demo

Wake the services in this order to avoid cold-start timeouts:

```powershell
curl.exe "https://zomato-user-order.onrender.com/health"
curl.exe "https://zomato-restaurant.onrender.com/health"
curl.exe "https://zomato-delivery-partner.onrender.com/health"
curl.exe "https://zomato-gateway.onrender.com/health"
```

Wait for each response before starting the demo. A service that has been asleep
takes about a minute to answer.

### Instance hours

Each awake service consumes one instance hour per real hour. A 30-minute demo
with all four awake consumes about 2 instance hours. Occasional demos will stay
far below the 750-hour monthly allowance.

When you are done, do nothing: services sleep after 15 minutes of inactivity
and stop consuming hours. You can also manually **Suspend** services from the
Render dashboard.

### Other costs

- The plan is free; no payment method is required.
- Outbound bandwidth and build minutes count against free allowances. This
  project's usage is small.
- If you add a payment method and exceed bandwidth, Render may bill the
  difference. If you do not add one, free services may be suspended until the
  next month.
- Upgrading to a paid Render instance removes the sleep behavior and private
  networking limits, but is not required for this project.

---

## 12. Security notes

Included in this deployment:

- HTTPS on all public services (Render-managed certificates).
- JWT secrets generated by Render, separately for customer and partner tokens.
- Internal order validation protected by a generated `INTERNAL_API_KEY`.
- Database credentials and the RabbitMQ URL stored only in Render's environment
  variables, not in Git.
- Neon connections use TLS.

Not included (acceptable for a learning deployment, not production):

- Rate limiting and abuse protection.
- Authentication on restaurant/food creation endpoints.
- Restricted CORS. The gateway allows all origins.
- Custom domains and WAF.
- Audit logs and monitoring beyond Render's basic logs.

Other recommendations:

- Rotate and delete the old CloudAMQP instance whose credentials were in local
  `.env` files.
- Never commit the local `.env` files.
- Use strong, unique passwords for Neon, Atlas, and CloudAMQP.
- If you fork this project, re-check `render.yaml` before deploying.

---

## 13. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Deploy fails with `Health check failed` | App crashed or is not listening on `$PORT` / `0.0.0.0` | Open **Logs**; look for the startup error below |
| `PostgreSQL connection failed` | Bad `DATABASE_URL`, password not URL-encoded, missing `sslmode=require`, Neon idle | Re-copy the pooled Neon URL; check special characters; restart the service |
| `password authentication failed for user` | Wrong database user/password | Update the URL in the dashboard and redeploy |
| `getaddrinfo ENOTFOUND` | Typo in a hostname | Re-copy the full connection string |
| `MongoServerError: bad auth` | Wrong Atlas password or unencoded special characters | Update `MONGO_URI`; percent-encode the password |
| Mongo connection times out | Render IP not allowed | Atlas **Network Access** -> allow `0.0.0.0/0` |
| `RabbitMQ connection failed: ACCESS_REFUSED` | Wrong URL, URL-encoded password issue, or deleted instance | Re-copy the `amqps://` URL from CloudAMQP |
| RabbitMQ keeps reconnecting | Free instance deleted/inactive or credentials changed | Open CloudAMQP dashboard; confirm the instance is running |
| `503 Restaurant service is unavailable` | Restaurant service is asleep or crashed | Wake it with its `/health` URL; check logs |
| Order stays `PLACED` | Delivery service was not running when the event was published | Start/wake delivery; durable queues deliver pending messages when it connects |
| `401 Unauthorized internal request` | `INTERNAL_API_KEY` mismatch between order and restaurant | Both get it from the shared env group; sync the Blueprint and redeploy both |
| `401 Authentication required` | Missing/expired JWT | Log in again; send `Authorization: Bearer <token>` |
| `409 Conflict` when accepting | Another partner accepted first | This is expected behavior |
| First request takes ~1 minute | Free service cold start | Wait; warm up before demos |
| Free services suspended mid-month | 750 instance hours exhausted | Wait for the next month or upgrade |
| Build does not run after push | Branch mismatch or `buildFilter` excluded the path | Check the service's branch and changed paths |
| Blueprint sync asks for secrets again | Secrets are only prompted at initial creation | Add missing values manually under **Environment** |
| Wrong region | Region cannot be changed | Create a new service/Blueprint in the desired region |

Logs are the fastest way to diagnose startup failures. A missing environment
variable usually appears as a connection error followed by the process exiting.

---

## 14. Environment variable map

This is what `render.yaml` creates. You do not enter the generated values.

### Shared groups

`zomato-common` (all four services):

| Variable | Value |
|---|---|
| `NODE_VERSION` | `22.20.0` |

`zomato-internal` (user-order + restaurant):

| Variable | Value |
|---|---|
| `INTERNAL_API_KEY` | Generated once by Render |

### zomato-gateway

| Variable | Source |
|---|---|
| `USER_ORDER_SERVICE_URL` | `zomato-user-order` public URL |
| `RESTAURANT_SERVICE_URL` | `zomato-restaurant` public URL |
| `DELIVERY_PARTNER_SERVICE_URL` | `zomato-delivery-partner` public URL |

### zomato-user-order

| Variable | Source |
|---|---|
| `DATABASE_URL` | You provide: Neon pooled URL |
| `RABBITMQ_URL` | You provide: CloudAMQP URL |
| `JWT_SECRET` | Generated separately for this service |
| `INTERNAL_API_KEY` | Shared group |
| `USER_ORDER_SERVICE_URL` | Its own public URL |
| `RESTAURANT_SERVICE_URL` | `zomato-restaurant` public URL |

### zomato-restaurant

| Variable | Source |
|---|---|
| `MONGO_URI` | You provide: Atlas `zomato_restaurants` URL |
| `RABBITMQ_URL` | You provide: CloudAMQP URL |
| `INTERNAL_API_KEY` | Shared group |
| `RESTAURANT_SERVICE_URL` | Its own public URL |

### zomato-delivery-partner

| Variable | Source |
|---|---|
| `MONGO_URI` | You provide: Atlas `zomato_delivery` URL |
| `RABBITMQ_URL` | You provide: CloudAMQP URL |
| `JWT_SECRET` | Generated separately for this service |
| `DELIVERY_PARTNER_SERVICE_URL` | Its own public URL |

Public service URLs are referenced through Render's `RENDER_EXTERNAL_URL` and
`fromService` links. Renaming a service does not break the wiring.

---

## 15. Cleanup

To stop using the free resources:

1. Render: delete the Blueprint or the four services.
2. CloudAMQP: delete the RabbitMQ instance.
3. MongoDB Atlas: delete the `ZomatoCluster` cluster (this deletes both
   databases).
4. Neon: delete the `zomato-users` project.
5. Optionally delete the GitHub repository.

Deleting the Render services stops instance-hour usage. External free services
do not charge you, but removing them keeps the account clean.
