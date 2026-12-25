import {
  arr,
  bool,
  int,
  method,
  num,
  obj,
  PersonId,
  Server,
  SessionId,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { breakdown } from "./plugin.ts";
export const messages = breakdown.messages({
  en: { title: "Session Breakdown" },
});
const Reply = obj({
  at: num(),
  model: str(),
  provider: str(),
  agent: bool(),
  input: num(),
  output: num(),
  cacheRead: num(),
  cacheWrite: num(),
  cost: num(),
});
export type Reply = Static<typeof Reply>;
const Session = obj({
  id: SessionId,
  title: str(),
  project: str(),
  projectId: str(),
  replies: arr(Reply),
});
const Snapshot = obj({
  sessions: arr(Session),
  failed: int(),
  unsupported: int(),
  differences: int(),
  toolCost: num(),
  backgroundCost: num(),
  backgroundTokens: num(),
  unpriced: int(),
});
export type Snapshot = Static<typeof Snapshot>;
export const Dashboard = breakdown.remote("dashboard", {
  version: 5,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ person: PersonId }),
  methods: { load: method(obj({}), Snapshot) },
});
