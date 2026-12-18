import { identity, board, check } from "./resource-board.mjs";
import { action } from "./resource-engine.mjs";

// The host provides session authentication, JSON middleware and a transaction wrapper.
export function registerResourceRoutes(app, transaction) {
  app.get("/api/resources/board", async (req, res) =>
    res.json(
      await transaction(async (q) =>
        board(q, await identity(q, req.session.uid), req.query.page),
      ),
    ),
  );
  app.post("/api/resources/action", async (req, res) => {
    await transaction(async (q) =>
      action(q, await identity(q, req.session.uid), req.body),
    );
    res.json({ ok: true });
  });
}
