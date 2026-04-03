# Finance Dashboard Backend

A RESTful backend API for a finance dashboard system with role-based access control, financial record management, and analytics endpoints.

**Built with:** Node.js · Express · MySQL · JWT Authentication

---

## Table of Contents

1. [Quick Start](#quick-start)
2. [Project Structure](#project-structure)
3. [Architecture & Design Decisions](#architecture--design-decisions)
4. [Role & Permission Matrix](#role--permission-matrix)
5. [Database Schema](#database-schema)
6. [API Reference](#api-reference)
7. [Error Handling](#error-handling)
8. [Assumptions & Tradeoffs](#assumptions--tradeoffs)

---

## Quick Start

### Prerequisites
- Node.js v16+
- MySQL 8.0+

### Setup

```bash
# 1. Clone and install
git clone <repo-url>
cd finance-backend
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your MySQL credentials

# 3. Create database and seed data
npm run setup-db

# 4. Start the server
npm run dev        # development (with nodemon)
npm start          # production
```

The server starts at `http://localhost:3000`

**Default admin account (seeded automatically):**
```
Email:    admin@finance.com
Password: Admin@123
```

---

## Project Structure

```
finance-backend/
├── src/
│   ├── config/
│   │   ├── db.js           # MySQL connection pool
│   │   └── setupDb.js      # Database creation + seeding script
│   ├── controllers/
│   │   ├── authController.js       # Register, login, me
│   │   ├── userController.js       # User management (admin)
│   │   ├── recordController.js     # Financial records CRUD
│   │   └── dashboardController.js  # Analytics & summary APIs
│   ├── middleware/
│   │   ├── auth.js         # JWT verification + role guards
│   │   └── validate.js     # express-validator error formatter
│   ├── routes/
│   │   ├── auth.js
│   │   ├── users.js
│   │   ├── records.js
│   │   └── dashboard.js
│   ├── utils/
│   │   ├── response.js     # Standardised API response helpers
│   │   └── audit.js        # Audit log writer
│   └── server.js           # Express app + entry point
├── .env.example
├── package.json
└── README.md
```

---

## Architecture & Design Decisions

### Separation of Concerns
Each layer has a single responsibility:
- **Routes** — declare endpoints and attach middleware/validators
- **Controllers** — handle business logic and call the database
- **Middleware** — cross-cutting concerns: auth, validation
- **Utils** — reusable helpers with no business logic

### Consistent Response Shape
Every endpoint returns the same JSON structure:
```json
{ "success": true,  "message": "...", "data": { ... } }
{ "success": false, "message": "...", "errors": [...] }
```
This makes frontend integration predictable and error-handling straightforward.

### Soft Deletes
Financial records are never physically deleted — they are flagged with `is_deleted = 1`. This preserves audit history and allows future recovery. The same principle applies to users (deactivated vs deleted).

### Audit Logging
Every write operation (create, update, delete, login) writes a row to `audit_log`. This is fire-and-forget (non-blocking) so audit failures never affect the main response.

### Connection Pooling
A MySQL connection pool (`connectionLimit: 10`) is shared across all controllers via `src/config/db.js`. This avoids the overhead of opening a new connection per request.

---

## Role & Permission Matrix

| Action | Viewer | Analyst | Admin |
|---|:---:|:---:|:---:|
| Login / Register | ✅ | ✅ | ✅ |
| View financial records | ✅ | ✅ | ✅ |
| View dashboard / analytics | ✅ | ✅ | ✅ |
| Create financial records | ❌ | ✅ | ✅ |
| Update financial records | ❌ | ✅ | ✅ |
| Delete financial records | ❌ | ❌ | ✅ |
| List / view users | ❌ | ❌ | ✅ |
| Update user role / status | ❌ | ❌ | ✅ |
| Deactivate users | ❌ | ❌ | ✅ |

---

## Database Schema

### `users`
| Column | Type | Notes |
|---|---|---|
| id | INT PK AUTO_INCREMENT | |
| name | VARCHAR(100) | |
| email | VARCHAR(150) UNIQUE | |
| password | VARCHAR(255) | bcrypt hash |
| role | ENUM('viewer','analyst','admin') | |
| is_active | TINYINT(1) | 1=active, 0=deactivated |
| created_at | DATETIME | |
| updated_at | DATETIME | auto-updates |

### `financial_records`
| Column | Type | Notes |
|---|---|---|
| id | INT PK AUTO_INCREMENT | |
| user_id | INT FK → users.id | who created it |
| amount | DECIMAL(15,2) | supports large values |
| type | ENUM('income','expense') | |
| category | VARCHAR(100) | e.g. Salary, Rent, Food |
| record_date | DATE | business date of the entry |
| notes | TEXT | optional description |
| is_deleted | TINYINT(1) | soft delete flag |
| created_at | DATETIME | |
| updated_at | DATETIME | |

### `audit_log`
| Column | Type | Notes |
|---|---|---|
| id | INT PK AUTO_INCREMENT | |
| user_id | INT FK → users.id | actor |
| action | VARCHAR(100) | CREATE, UPDATE, DELETE, LOGIN |
| entity | VARCHAR(50) | financial_record, user |
| entity_id | INT | affected row ID |
| detail | TEXT | JSON snapshot of changes |
| created_at | DATETIME | |

---

## API Reference

### Base URL
```
http://localhost:3000/api
```

All protected routes require:
```
Authorization: Bearer <jwt_token>
```

---

### Auth

#### POST `/auth/register`
Create a new user account. Defaults to `viewer` role.

**Request:**
```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "secret123",
  "role": "analyst"
}
```
**Response 201:**
```json
{
  "success": true,
  "message": "Account created successfully",
  "data": { "id": 2, "name": "Jane Doe", "email": "jane@example.com", "role": "analyst" }
}
```

---

#### POST `/auth/login`
Authenticate and receive a JWT token.

**Request:**
```json
{ "email": "admin@finance.com", "password": "Admin@123" }
```
**Response 200:**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": { "id": 1, "name": "Super Admin", "email": "admin@finance.com", "role": "admin" }
  }
}
```

---

#### GET `/auth/me` 🔒
Returns the current authenticated user.

---

### Users *(Admin only)*

| Method | Endpoint | Description |
|---|---|---|
| GET | `/users` | List all users. Supports `?role=&is_active=&page=&limit=` |
| GET | `/users/:id` | Get a single user |
| PATCH | `/users/:id` | Update name, role, or is_active |
| DELETE | `/users/:id` | Deactivate a user (soft delete) |

**PATCH `/users/:id` example:**
```json
{ "role": "analyst", "is_active": true }
```

---

### Financial Records

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/records` | All | List records with filters + pagination |
| GET | `/records/:id` | All | Get a single record |
| POST | `/records` | Analyst, Admin | Create a record |
| PATCH | `/records/:id` | Analyst, Admin | Update a record (partial) |
| DELETE | `/records/:id` | Admin | Soft-delete a record |

#### GET `/records` — Query Parameters

| Param | Example | Description |
|---|---|---|
| `type` | `income` | Filter by type |
| `category` | `Salary` | Filter by category (partial match) |
| `start_date` | `2025-01-01` | From date |
| `end_date` | `2025-03-31` | To date |
| `page` | `1` | Page number |
| `limit` | `20` | Results per page |
| `sort` | `amount` | Sort field |
| `order` | `ASC` | Sort direction |

#### POST `/records` — Request Body
```json
{
  "amount": 50000,
  "type": "income",
  "category": "Salary",
  "record_date": "2025-04-01",
  "notes": "April salary"
}
```

---

### Dashboard *(All authenticated roles)*

| Method | Endpoint | Description |
|---|---|---|
| GET | `/dashboard/summary` | Total income, expenses, net balance |
| GET | `/dashboard/category-breakdown` | Totals grouped by category |
| GET | `/dashboard/monthly-trend` | Income vs expense by month. `?year=2025` |
| GET | `/dashboard/recent-activity` | Last N records. `?limit=10` |
| GET | `/dashboard/type-split` | Income vs expense count and total |

#### GET `/dashboard/summary` — Response
```json
{
  "success": true,
  "data": {
    "total_income": 160000,
    "total_expenses": 11500,
    "net_balance": 148500,
    "record_count": 8
  }
}
```

#### GET `/dashboard/monthly-trend?year=2025` — Response
```json
{
  "success": true,
  "data": {
    "year": 2025,
    "trend": [
      { "month": "2025-01", "income": 50000, "expenses": 4500, "net": 45500 },
      { "month": "2025-02", "income": 60000, "expenses": 2000, "net": 58000 }
    ]
  }
}
```

---

## Error Handling

| HTTP Status | When |
|---|---|
| 400 | Validation failed / bad request |
| 401 | Missing or invalid JWT |
| 403 | Valid JWT but insufficient role |
| 404 | Resource not found |
| 500 | Unexpected server error |

**Validation error example (400):**
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    { "field": "amount", "message": "Amount must be a positive number" },
    { "field": "type",   "message": "Type must be income or expense" }
  ]
}
```

---

## Assumptions & Tradeoffs

| Decision | Rationale |
|---|---|
| `DECIMAL(15,2)` for amount | Avoids floating-point rounding errors common with FLOAT. Supports values up to 9.99 trillion. |
| Soft delete for records | Financial data should never be permanently removed — required for audit trails and potential recovery. |
| Analyst can create/update but not delete | Analysts are operational users who enter data; only admins should be able to remove records to prevent accidental data loss. |
| JWT stored client-side (stateless) | Simpler to scale horizontally. Tradeoff: tokens cannot be individually revoked before expiry. A token blocklist could be added if needed. |
| Audit log is non-blocking | Audit failures must never cause a 500 for the user. Logged silently to console. |
| No password reset endpoint | Out of scope for this assignment. In production, an email-based flow would be added. |
| Pagination defaults to 20 | Prevents large result sets from causing memory pressure. Frontend can request up to any limit. |
