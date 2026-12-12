# Zomato Microservices (Beginner Edition)

A small food-delivery backend built with **Node.js + Express** using a
microservices style. Each service owns its own database and they communicate
through **RabbitMQ events**.

This project is intentionally simple: plain JavaScript, small files, no
TypeScript, no Docker, and no complex abstractions.

---

## 1. Architecture

```
                         +-------------------+
   Client (curl/Postman) |   API Gateway     |  http://localhost:4000
                         |   (Express)       |
                         +---------+---------+
                                   |
          +------------------------+-------------------------+
          |                        |                         |
          v                        v                         v
 +------------------+    +--------------------+    +----------------------+
 | user-order-      |    | restaurant-        |    | delivery-partner-    |
 | service  :5001   |    | service  :5002     |    | service  :5003       |
 |                  |    |                    |    |                      |
 | PostgreSQL       |    | MongoDB            |    | MongoDB              |
 | users, orders    |    | restaurants, foods |    | partners, deliveries |
 +--------+---------+    +---------+----------+    +----------+-----------+
          |                        |                          |
          |  publishes             |  consumes                |  consumes
          |  ORDER_PLACED          |  order_events            |  delivery_order_events
          v                        v                          v
 +--------------------------------------------------------------------------+
 |                            RabbitMQ (cloud or local)                     |
 +--------------------------------------------------------------------------+
          ^
          |  consumes delivery_status_events
          |
 +--------+---------+
 | user-order-      |   delivery-partner-service publishes
 | service          |   DELIVERY_STATUS_UPDATED
 +------------------+
```

### Services

| Service | Port | Database | Responsibility |
|---|---|---|---|
| api-gateway | 4000 | - | Single entry point, forwards requests |
| user-order-service | 5001 | PostgreSQL | Users, login (JWT), orders |
| restaurant-service | 5002 | MongoDB | Restaurants, foods, order validation |
| delivery-partner-service | 5003 | MongoDB | Partners, delivery assignments |

### Why separate queues?

`order_events` and `delivery_order_events` both receive the same
`ORDER_PLACED` event from the order service. If the restaurant service and the
delivery service shared one queue, RabbitMQ would give each message to only
**one** of them. Separate queues make the event reach **both** services.

---

## 2. Folder structure

```
zomato-microservices/
├── api-gateway/
│   ├── src/server.js
│   ├── .env.example
│   └── package.json
└── services/
    ├── user-order-service/
    │   ├── src/
    │   │   ├── config/db.js
    │   │   ├── controllers/
    │   │   ├── middleware/auth.js
    │   │   ├── rabbitmq/{connection,publisher,consumer}.js
    │   │   ├── routes/
    │   │   └── server.js
    │   └── package.json
    ├── restaurant-service/
    │   ├── src/
    │   │   ├── config/db.js
    │   │   ├── controllers/
    │   │   ├── models/
    │   │   ├── rabbitmq/{connection,consumer}.js
    │   │   ├── routes/
    │   │   └── server.js
    │   └── package.json
    └── delivery-partner-service/
        ├── src/
        │   ├── config/db.js
        │   ├── controllers/
        │   ├── middleware/auth.js
        │   ├── models/
        │   ├── rabbitmq/{connection,consumer,publisher}.js
        │   ├── routes/
        │   └── server.js
        └── package.json
```

---

## 3. Prerequisites

- **Node.js 22.x** (check with `node --version`)
- **MongoDB** running on `localhost:27017`
- **PostgreSQL** running locally
- **RabbitMQ** (local or a free CloudAMQP instance)

Current local `.env` files expect:

- PostgreSQL on port **5433** (change `DB_PORT` if yours is 5432)
- MongoDB on port **27017**
- RabbitMQ URL in `RABBITMQ_URL` (the project currently points to CloudAMQP)

### Create the PostgreSQL database

Tables are created automatically on startup, but the database must exist:

```sql
CREATE DATABASE zomato_users;
```

---

## 4. Setup

Each service has its own `.env`. Copy the example file and fill in your values:

```powershell
Copy-Item api-gateway\.env.example api-gateway\.env
Copy-Item services\user-order-service\.env.example services\user-order-service\.env
Copy-Item services\restaurant-service\.env.example services\restaurant-service\.env
Copy-Item services\delivery-partner-service\.env.example services\delivery-partner-service\.env
```

Then edit each `.env`:

| Variable | Where | Meaning |
|---|---|---|
| `PORT` | all | Port the service listens on |
| `DB_*` | user-order-service | PostgreSQL connection |
| `DATABASE_URL` | user-order-service | Optional hosted PostgreSQL URL (takes priority over `DB_*`) |
| `DB_SSL` | user-order-service | Optional SSL override: `true` or `false` |
| `MONGO_URI` | restaurant + delivery | MongoDB database name |
| `JWT_SECRET` | user-order + delivery | Secret used to sign tokens |
| `RESTAURANT_SERVICE_URL` | user-order-service | `http://localhost:5002` |
| `INTERNAL_API_KEY` | user-order + restaurant | Same secret on both services; protects the internal order-validation route |
| `RABBITMQ_URL` | all except gateway | AMQP connection string |
| `USER_ORDER_SERVICE_URL` | api-gateway | `http://localhost:5001` |
| `RESTAURANT_SERVICE_URL` | api-gateway | `http://localhost:5002` |
| `DELIVERY_PARTNER_SERVICE_URL` | api-gateway | `http://localhost:5003` |

Install dependencies (once per service):

```powershell
npm install --prefix api-gateway
npm install --prefix services\user-order-service
npm install --prefix services\restaurant-service
npm install --prefix services\delivery-partner-service
```

---

## 5. Run the services

Open **four terminals** (one per process):

```powershell
# Terminal 1 - user & orders
npm run dev --prefix services\user-order-service

# Terminal 2 - restaurants & food
npm run dev --prefix services\restaurant-service

# Terminal 3 - delivery partners
npm run dev --prefix services\delivery-partner-service

# Terminal 4 - API gateway
npm run dev --prefix api-gateway
```

Health checks:

```powershell
curl.exe http://localhost:4000/health
curl.exe http://localhost:5001/health
curl.exe http://localhost:5002/health
curl.exe http://localhost:5003/health
```

Use `npm start` instead of `npm run dev` if you do not want auto-reload.

---

## 6. Status lifecycles

Order status (user-order-service):

```
PLACED -> ACCEPTED -> PICKED_UP -> DELIVERED
```

Delivery assignment status (delivery-partner-service):

```
AVAILABLE -> ACCEPTED -> PICKED_UP -> DELIVERED
```

Each status change in the delivery service publishes an event. The order
service consumes it and updates the matching order, so a customer can track
the order with `GET /api/orders/:id`.

---

## 7. Event flow

```
Customer places order
  user-order-service
    1. validates items with restaurant-service
    2. inserts order with status PLACED
    3. publishes ORDER_PLACED to:
         - order_events             (restaurant-service logs it)
         - delivery_order_events    (delivery service creates an AVAILABLE assignment)

Delivery partner accepts / picks up / delivers
  delivery-partner-service
    1. updates the assignment status in MongoDB
    2. publishes DELIVERY_STATUS_UPDATED to delivery_status_events

  user-order-service consumes it and moves order status forward
```

Events carry the order id, so the services stay loosely coupled and do not
call each other directly for status updates.

---

## 8. API reference

All endpoints below can also be called directly on the service ports.

### Authentication (user-order-service)

| Method | Gateway path | Auth | Body |
|---|---|---|---|
| POST | `/api/auth/register` | no | `{ "name", "email", "password" }` |
| POST | `/api/auth/login` | no | `{ "email", "password" }` |

Login returns a JWT. Send it as `Authorization: Bearer <token>`.

### Orders (user-order-service)

| Method | Gateway path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/orders` | yes | Place an order |
| GET | `/api/orders` | yes | List my orders |
| GET | `/api/orders/:id` | yes | Track one of my orders |

Place order body:

```json
{
  "restaurantId": "<mongo restaurant _id>",
  "items": [{ "foodId": "<mongo food _id>", "quantity": 2 }],
  "deliveryAddress": "221B Baker Street, Bengaluru"
}
```

### Restaurants (restaurant-service)

| Method | Gateway path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/restaurants` | no | Create restaurant |
| GET | `/api/restaurants` | no | List all restaurants |
| GET | `/api/restaurants?registrationId=spicehub` | no | Find one restaurant |
| DELETE | `/api/restaurants?registrationId=spicehub` | no | Delete restaurant + its foods |
| POST | `/api/food` | no | Add a food item |
| GET | `/api/food?registrationId=spicehub` | no | List foods of a restaurant |

Create restaurant body:

```json
{ "registrationId": "spicehub", "name": "Spice Hub", "address": "MG Road" }
```

Add food body:

```json
{ "registrationId": "spicehub", "name": "Paneer Pizza", "price": 250 }
```

### Delivery partners (delivery-partner-service)

| Method | Gateway path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/delivery/auth/register` | no | Register partner |
| POST | `/api/delivery/auth/login` | no | Login partner |
| PATCH | `/api/delivery/partners/status` | yes | Go online/offline |
| GET | `/api/delivery/assignments/available` | yes | See unassigned orders |
| GET | `/api/delivery/assignments/my` | yes | My deliveries |
| POST | `/api/delivery/assignments/:id/accept` | yes | Accept an order |
| POST | `/api/delivery/assignments/:id/pickup` | yes | Mark picked up |
| POST | `/api/delivery/assignments/:id/deliver` | yes | Mark delivered |

Register body:

```json
{ "name": "Ravi", "email": "ravi@example.com", "password": "secret123" }
```

Go online body:

```json
{ "isOnline": true }
```

A partner must be online to accept an order. Accepting is atomic, so two
partners cannot accept the same order: the second one gets `409 Conflict`.

---

## 9. End-to-end smoke test (PowerShell)

Make sure all four services are running, then run the bundled smoke test from
the project root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\e2e-smoke-test.ps1 `
  -Gateway "http://localhost:4000" `
  -RestaurantServiceUrl "http://localhost:5002"
```

The script:

- registers a customer and logs in
- creates a restaurant and a food item
- places an order
- registers/logs in a delivery partner and goes online
- accepts, picks up, and delivers the assignment
- waits for the order status to become `DELIVERED`
- checks that the internal validation endpoint returns `401` without a valid
  key

Expected output ends with:

```
SUCCESS: order <id> reached DELIVERED
SUCCESS: internal validation returned 401 without a valid key
SMOKE TEST PASSED
```

The script uses `Invoke-RestMethod`, so it also works on Windows PowerShell 5.1
(where `curl.exe` can mangle the quotes inside JSON arguments). It generates
unique emails and registration IDs on every run, so you can run it repeatedly.
See the [API reference](#8-api-reference) if you want to call the endpoints
manually.

---

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| `ECONNREFUSED` from gateway | Start the target service; check the URL in `api-gateway/.env` |
| `PostgreSQL connection failed` | Start PostgreSQL; check `DB_*` values; ensure `zomato_users` exists |
| `Failed to connect MongoDB` | Start MongoDB (`mongod` or the MongoDB service) |
| `RabbitMQ connection failed` | Check `RABBITMQ_URL`; for CloudAMQP confirm the instance is running |
| Order stuck at `PLACED` | Ensure delivery-partner-service is running so it consumes `delivery_order_events` |
| `E11000 duplicate key ... ownerId_1` | Old unique index from an earlier schema. In `mongosh`: `use zomato_restaurants` then `db.restaurants.dropIndex("ownerId_1")` |
| `401 Authentication required` | Send `Authorization: Bearer <token>`; tokens expire after 1 hour |
| `503 Restaurant service is unavailable` | The order service cannot reach restaurant-service |
| Port already in use | Stop the old process or change `PORT` in the relevant `.env` |

RabbitMQ queues are durable, so if a consumer is temporarily offline, events
wait in the queue and are processed when it reconnects.

---

## 11. Security notes

- The checked-in `.env` files contain **real credentials**. Rotate the
  CloudAMQP credentials and your database password before sharing this repo.
- `.gitignore` files are included; never commit `.env` files.
- `JWT_SECRET` must be a long random string in a real project.
- The internal order-validation endpoint now requires the
  `x-internal-api-key` header. `user-order-service` sends it automatically, and
  `restaurant-service` rejects requests where the key is missing or wrong.
- Restaurant and food creation endpoints are still unauthenticated. Treat this
  project as a learning/demo deployment, not a real production system.

---

## 12. Deploying to Render

See [DEPLOYMENT.md](DEPLOYMENT.md) for a complete step-by-step guide to deploy
this project on Render's free tier, using Neon (PostgreSQL), MongoDB Atlas, and
CloudAMQP.

---

## 13. Possible next steps

- Payment service and order cancellation
- Partner location tracking and ETA
- Ratings for restaurants and partners
- Docker Compose for one-command startup
- Automated tests with Jest/Supertest
