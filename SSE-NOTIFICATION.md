# Sistema de Notificaciones en Tiempo Real - MVP SSE

## 📋 VISIÓN EJECUTIVA

**Objetivo:** Sistema de notificaciones en tiempo real para ACore CRM. Cuando un contacto cambia de estado (lead → prospecto → cliente), los usuarios conectados lo ven instantáneamente sin recargar.

**Scope MVP:**

- 20 usuarios activos (no concurrentes, pero sí en sesiones largas)
- Notificaciones por cambios de estado en el CRM
- Persistencia básica en memoria (sin base de datos externa)
- SSE puro (no Socket.io, no WebSockets complejos)
- Escalable después sin reescribir arquitectura

**Plazo:** Código funcional y en producción en 7 días.

---

## 🏗️ ARQUITECTURA MVP

```
┌─────────────────────────────────────────────────────────────┐
│                      FRONTEND (React)                       │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  useEffect(() => new EventSource('/api/notify'))    │  │
│  │  Listener en background, UI actualiza al recibir    │  │
│  └──────────────────────────────────────────────────────┘  │
└──────────────────────┬──────────────────────────────────────┘
                       │ SSE (HTTP unidireccional)
                       │ (GET /api/notify?userId=123)
┌──────────────────────▼──────────────────────────────────────┐
│                   BACKEND (Node.js/NestJS)                  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │         NotificationService                          │  │
│  │  ┌────────────────────────────────────────────────┐  │  │
│  │  │ connections: Map<userId, Response>            │  │  │
│  │  │ queue: Map<userId, Notification[]>            │  │  │
│  │  │                                                │  │  │
│  │  │ broadcast(userId, data) ─► escribir al SSE   │  │  │
│  │  └────────────────────────────────────────────────┘  │  │
│  └──────────────────────────────────────────────────────┘  │
│                       ▲                                     │
│                       │                                     │
│  ┌────────────────────┴──────────────────────────────────┐ │
│  │      Disparadores (CRM State Changes)                │ │
│  │  - PUT /crm/contact/:id/status                       │ │
│  │  - DELETE /crm/contact/:id                           │ │
│  │  - POST /crm/activity (crear actividad)             │ │
│  │                                                       │ │
│  │  ┌─ Cada cambio llama:                              │ │
│  │  │  notificationService.notify(userId, {            │ │
│  │  │    type: 'contact-status-changed',               │ │
│  │  │    data: { contactId, newStatus }                │ │
│  │  │  })                                               │ │
│  └───────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

**Por qué SSE y no WebSocket:**

- SSE es HTTP estándar, funciona con proxies y firewalls sin problemas
- Reconexión automática nativa (no hay que implementar)
- Para 20 usuarios, overhead negligible vs WebSocket
- Código servidor 70% más simple
- Si después necesitas escalar, migras a Socket.io, pero la lógica de negocio no cambia

---

## 🔧 STACK DECISIVO

| Componente                     | Opción                                                            | Por qué NO alternativa                          |
| ------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------- |
| Runtime                        | Node.js 18+                                                       | Ya lo usas en ACore                             |
| Framework                      | NestJS (si ya lo usas en CRM) O Express (si necesitas MVP rápido) | NestJS = boilerplate, Express = 200 líneas MVP  |
| Almacenamiento SSE             | Memory Map `Map<string, Response>`                                | Redis viene después si escalas a 1000+ usuarios |
| Persistencia de notificaciones | Memory Array `Notification[]`                                     | Suficiente para MVP. Después → PostgreSQL       |
| Autenticación                  | JWT (ya tienes en CRM)                                            | Sin cambios                                     |
| Deployment                     | Railway o Render (free tier)                                      | $0 iniciales                                    |

**Recomendación:**

- Si tu CRM en ACore ya usa NestJS → úsalo aquí para consistencia
- Si usas Express → mejor Express puro para no cargar dependencias

---

## 📁 ESTRUCTURA DE CÓDIGO

```
notification-service/
├── src/
│   ├── modules/
│   │   └── notifications/
│   │       ├── notifications.service.ts       ← Lógica pura
│   │       ├── notifications.controller.ts    ← Endpoints SSE
│   │       ├── notifications.gateway.ts       ← Manejo de conexiones
│   │       └── dto/
│   │           └── notification.dto.ts
│   ├── middleware/
│   │   └── auth.middleware.ts                 ← Verificar JWT en SSE
│   ├── app.module.ts
│   └── main.ts
├── test/
│   └── notifications.integration.test.ts      ← Pruebas reales
├── docker-compose.yml                         ← (Opcional para local)
├── .env.example
├── package.json
└── README.md
```

---

## 🛠️ IMPLEMENTACIÓN: FASES (7 DÍAS)

### **DÍA 1-2: MVP Crudo (El "1.0 que funciona")**

**Objetivo:** Un servidor Node.js que:

1. Acepta cliente SSE en GET `/api/notify?userId=123`
2. Almacena conexión en Map
3. Puedo disparar manualmente una notificación con POST `/api/notify/send`
4. Cliente la recibe en vivo

**Qué entregar hoy:**

- [ ] Repo creado en GitHub (nombre: `notification-service` o similar)
- [ ] Express server corriendo localmente
- [ ] Un cliente HTML de prueba (index.html en public/) que se conecta a SSE
- [ ] Endpoint POST para testing que dispara notificación
- [ ] README con "cómo correr localmente en 2 minutos"

**Código base (Express):**

```javascript
// src/server.js
const express = require("express");
const app = express();

// En memoria
const connections = new Map(); // userId -> Response
const notifications = new Map(); // userId -> Notification[]

app.use(express.json());

// GET /api/notify?userId=123
app.get("/api/notify", (req, res) => {
  const userId = req.query.userId;

  if (!userId) {
    return res.status(400).json({ error: "userId required" });
  }

  // Headers SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");

  // Guardar conexión
  connections.set(userId, res);

  // Enviar notificaciones pendientes
  const pending = notifications.get(userId) || [];
  pending.forEach((notif) => {
    res.write(`data: ${JSON.stringify(notif)}\n\n`);
  });
  notifications.delete(userId);

  // Keepalive cada 30s
  const keepalive = setInterval(() => {
    res.write(": keepalive\n\n");
  }, 30000);

  // Cleanup al desconectar
  req.on("close", () => {
    clearInterval(keepalive);
    connections.delete(userId);
  });
});

// POST /api/notify/send (testing)
app.post("/api/notify/send", (req, res) => {
  const { userId, type, data } = req.body;

  const notif = {
    id: Date.now(),
    type,
    data,
    timestamp: new Date(),
  };

  const conn = connections.get(userId);
  if (conn) {
    conn.write(`data: ${JSON.stringify(notif)}\n\n`);
  } else {
    // Guardar para cuando se conecte
    const pending = notifications.get(userId) || [];
    pending.push(notif);
    notifications.set(userId, pending);
  }

  res.json({ sent: !!conn });
});

app.listen(3001, () => {
  console.log("Notification service listening on :3001");
});
```

**Cliente de prueba (public/index.html):**

```html
<!DOCTYPE html>
<html>
  <head>
    <title>SSE Notification Test</title>
  </head>
  <body>
    <h1>Notification Service Test</h1>
    <input id="userId" placeholder="User ID" value="user-1" />
    <button onclick="connect()">Connect</button>
    <button onclick="disconnect()">Disconnect</button>
    <div id="notifications"></div>

    <hr />
    <h2>Send Test Notification</h2>
    <input id="testUserId" placeholder="User ID" value="user-1" />
    <input id="testType" placeholder="Type" value="contact-status-changed" />
    <button onclick="sendTest()">Send</button>

    <script>
      let eventSource;

      function connect() {
        const userId = document.getElementById("userId").value;
        eventSource = new EventSource(`/api/notify?userId=${userId}`);

        eventSource.onmessage = (e) => {
          const data = JSON.parse(e.data);
          const div = document.createElement("div");
          div.innerHTML = `<strong>${data.type}</strong>: ${JSON.stringify(data.data)} @ ${data.timestamp}`;
          document.getElementById("notifications").appendChild(div);
        };

        eventSource.onerror = () => {
          console.error("SSE error");
        };
      }

      function disconnect() {
        if (eventSource) eventSource.close();
      }

      async function sendTest() {
        const userId = document.getElementById("testUserId").value;
        const type = document.getElementById("testType").value;

        await fetch("/api/notify/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId,
            type,
            data: { contactId: "contact-123", newStatus: "prospect" },
          }),
        });
      }
    </script>
  </body>
</html>
```

---

### **DÍA 3-4: Integración CRM (El "que funcione de verdad")**

**Objetivo:** Las notificaciones se disparan cuando cambios reales en el CRM.

**Qué integrar:**

1. Endpoint de cambio de estado en CRM llama a `notificationService.notify()`
2. JWT middleware en SSE para validar usuario
3. Tests básicos de integración

**En tu CRM existente (ejemplo NestJS):**

```typescript
// crm/src/contacts/contacts.service.ts

constructor(
  private notificationService: NotificationService
) {}

async updateContactStatus(
  contactId: string,
  newStatus: string,
  userId: string
) {
  // Cambio en BD
  const contact = await this.contactsRepository.update(
    { id: contactId },
    { status: newStatus }
  );

  // Notificar al usuario
  this.notificationService.notify(userId, {
    type: 'contact-status-changed',
    data: {
      contactId,
      newStatus,
      contactName: contact.name
    }
  });

  return contact;
}
```

**En el service de notificaciones (NestJS):**

```typescript
// notifications.service.ts
import { Injectable } from "@nestjs/common";

@Injectable()
export class NotificationsService {
  private connections = new Map<string, any>(); // userId -> Response
  private queue = new Map<string, any[]>(); // userId -> Notification[]

  registerConnection(userId: string, response: any) {
    this.connections.set(userId, response);

    // Enviar queue pendiente
    const pending = this.queue.get(userId) || [];
    pending.forEach((notif) => this.writeSSE(response, notif));
    this.queue.delete(userId);
  }

  notify(userId: string, notification: any) {
    const timestamp = new Date();
    const payload = {
      id: Date.now(),
      ...notification,
      timestamp,
    };

    const conn = this.connections.get(userId);
    if (conn && !conn.writableEnded) {
      this.writeSSE(conn, payload);
    } else {
      // Queue si no está conectado
      const pending = this.queue.get(userId) || [];
      pending.push(payload);
      this.queue.set(userId, pending);
    }
  }

  private writeSSE(response: any, data: any) {
    response.write(`data: ${JSON.stringify(data)}\n\n`);
  }

  unregisterConnection(userId: string) {
    this.connections.delete(userId);
  }
}
```

---

### **DÍA 5: Producción Mínima (El "está listo")**

**Qué hacer:**

1. Dockerfile básico
2. Variables de entorno (.env)
3. Deploy en Railway/Render
4. README con instrucciones de producción

**Dockerfile:**

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY src ./src
EXPOSE 3001
CMD ["node", "src/server.js"]
```

**.env.example:**

```
NODE_ENV=production
PORT=3001
CRM_API_URL=https://api.acore.local
JWT_SECRET=tu-secret-aqui
LOG_LEVEL=info
```

**Deploy:**

- Conectar repo a Railway/Render
- Variables de entorno en panel
- Deploy automático en push a main

---

### **DÍA 6-7: Tests + Pulido**

**Tests de integración (Jest):**

```javascript
describe("NotificationService", () => {
  it("should send notification to connected user", async () => {
    // Mock SSE response
    const mockResponse = { write: jest.fn() };

    const service = new NotificationsService();
    service.registerConnection("user-1", mockResponse);

    service.notify("user-1", {
      type: "contact-status-changed",
      data: { contactId: "123" },
    });

    expect(mockResponse.write).toHaveBeenCalled();
    expect(mockResponse.write.mock.calls[0][0]).toContain(
      "contact-status-changed",
    );
  });

  it("should queue notification for disconnected user", async () => {
    const service = new NotificationsService();

    service.notify("user-2", {
      type: "test",
      data: {},
    });

    const mockResponse = { write: jest.fn() };
    service.registerConnection("user-2", mockResponse);

    expect(mockResponse.write).toHaveBeenCalled();
  });
});
```

**Pulido:**

- [ ] Error handling decente (no crashes si cliente desconecta)
- [ ] Logs estructurados
- [ ] CORS configurado
- [ ] Rate limiting en endpoint de testing
- [ ] README con ejemplos de uso

---

## 🚀 DESPUÉS DEL MVP (Roadmap para escalar)

**Cuando llegues a 100+ usuarios concurrentes:**

1. **Redis para conexiones distribuidas**
   - Reemplazar `Map<userId, Response>` con Redis pub/sub
   - Permitir múltiples instancias del servicio
   - **Tiempo:** 2 días

2. **PostgreSQL para persistencia**
   - Tabla `notifications` con userId, type, data, read, created_at
   - Endpoint GET `/api/notify/history?userId=123&limit=50`
   - **Tiempo:** 2 días

3. **Métricas y monitoreo**
   - Prometheus metrics (conexiones activas, notificaciones enviadas)
   - AlertManager si se cae el servicio
   - **Tiempo:** 1 día

4. **WebSockets opcionales**
   - Socket.io para comunicación bidireccional (si necesitas "read receipts", typing indicators, etc.)
   - Mantener SSE como fallback
   - **Tiempo:** 3 días

---

## ✅ CHECKLIST PARA COMPLETAR HOY

**Hoy terminas el Día 1-2, nada de investigación:**

- [ ] Repo creado en GitHub con nombre claro
- [ ] `npm init` + dependencias mínimas (express, dotenv)
- [ ] Servidor SSE corriendo: `node src/server.js`
- [ ] Cliente HTML conectándose sin errores
- [ ] Endpoint POST `/api/notify/send` disparando notificaciones visibles
- [ ] README con "npm install && npm start"
- [ ] PUSH a GitHub (no commits en local)

**Si todo eso está en 4 horas → pasas a Día 3. Si no → no avanzas más hasta que funcione.**

---

## 🎯 MÉTRICAS DE ÉXITO REAL

| Hito            | Plazo | Criterio "Está hecho"                                             |
| --------------- | ----- | ----------------------------------------------------------------- |
| MVP funcional   | Día 2 | Cliente HTML ve notificaciones en vivo desde CLI `curl`           |
| Integración CRM | Día 4 | Cambio de estado en CRM = notificación en cliente sin manual POST |
| En producción   | Día 5 | URL pública, accesible desde afuera, sin SSL errors               |
| Tests básicos   | Día 7 | `npm test` pasa, cobertura >70% en service                        |

---

## ⚠️ TRAMPAS COMUNES QUE VAS A EVITAR

**"Pero y si después necesito WebSockets?"**
→ SSE es HTTP. Migrarlo a Socket.io después es 1-2 días. Ahora no. Haz funcionar primero.

**"¿Debería usar Redis desde el inicio?"**
→ No. Un Map<> es más rápido en desarrollo y suficiente para 20 usuarios. Redis cuando tengas problema real de memoria.

**"¿Y si me desconectan por inactividad?"**
→ Implementa keepalive (`: comentario\n\n` cada 30s). Cliente reconecta automático. Problema resuelto.

**"¿Autenticación OAuth?"**
→ No. JWT que ya tienes es suficiente. OAuth viene después si es necesario.

**"¿Debería dockerizar de entrada?"**
→ No. Corre local en Día 1-4. Docker en Día 5 cuando esté estable.

---

## 📚 REFERENCIAS MÍNIMAS (Solo estas, nada más)

- MDN SSE: https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events
- EventSource API: https://html.spec.whatwg.org/multipage/server-sent-events.html
- Express docs: https://expressjs.com (si usas Express, no investigues NestJS)

**NO investigues:**

- ❌ Socket.io (aún no)
- ❌ Event sourcing patterns (aún no)
- ❌ Distributed tracing (aún no)
- ❌ Comparativas Redis vs RabbitMQ (aún no)

---

## 💬 COMUNICACIÓN DEL PROYECTO

**En tu portafolio, cuando termines:**

> _"Sistema de notificaciones en tiempo real para CRM. MVP con SSE, 20 usuarios activos, notificaciones de cambios de estado en vivo. Deployado en Railway. Escalable a 1000+ usuarios con Redis (roadmap). [GitHub link] [Live demo]"_

Eso es un proyecto que alguien puede clonar, correr, y entender en 2 minutos. Eso vale dinero en una entrevista.

---
