import { Client, type StompSubscription } from "@stomp/stompjs";
import SockJS from "sockjs-client";

type SubscriptionEntry = {
  destination: string;
  callback: (body: any) => void;
  stompSub?: StompSubscription;
};

const WS_URL =
  (import.meta.env.VITE_WS_URL as string | undefined) ??
  "http://localhost:8080/ws";

class WebSocketService {
  private client: Client | null = null;
  private currentToken: string | null = null;
  private nextSubId = 1;
  private subscriptions = new Map<number, SubscriptionEntry>();

  connect(token?: string | null) {
    const authToken = token ?? localStorage.getItem("token");
    if (!authToken) return;

    if (this.client?.active && this.currentToken === authToken) {
      return;
    }

    if (this.client?.active) {
      this.client.deactivate();
    }

    this.currentToken = authToken;
    this.client = new Client({
      webSocketFactory: () => new SockJS(WS_URL),
      connectHeaders: {
        Authorization: `Bearer ${authToken}`,
      },
      reconnectDelay: 5000,

      onConnect: () => {
        this.subscriptions.forEach((entry) => {
          this.attachSubscription(entry);
        });
      },

      onDisconnect: () => {
        this.subscriptions.forEach((entry) => {
          entry.stompSub = undefined;
        });
      },

      onStompError: (frame) => {
        console.error("STOMP error:", frame.headers["message"], frame.body);
      },
    });

    this.client.activate();
  }

  disconnect() {
    this.subscriptions.forEach((entry) => {
      entry.stompSub?.unsubscribe();
      entry.stompSub = undefined;
    });
    if (this.client) {
      this.client.deactivate();
      this.client = null;
    }
    this.currentToken = null;
  }

  private attachSubscription(entry: SubscriptionEntry) {
    if (!this.client?.connected) return;
    entry.stompSub?.unsubscribe();
    entry.stompSub = this.client.subscribe(entry.destination, (message) => {
      try {
        entry.callback(JSON.parse(message.body));
      } catch (err) {
        console.error("Failed to parse WebSocket message:", err);
      }
    });
  }

  subscribe(destination: string, callback: (body: any) => void) {
    const id = this.nextSubId++;
    const entry: SubscriptionEntry = { destination, callback };
    this.subscriptions.set(id, entry);

    if (this.client?.connected) {
      this.attachSubscription(entry);
    }

    return () => {
      const existing = this.subscriptions.get(id);
      existing?.stompSub?.unsubscribe();
      this.subscriptions.delete(id);
    };
  }

  publish(destination: string, body: unknown): boolean {
    if (!this.client?.connected) return false;

    this.client.publish({
      destination,
      body: JSON.stringify(body),
    });
    return true;
  }
}

export default new WebSocketService();