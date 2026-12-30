import express from "express";
import { mailvettedGuard } from "./mailvetted-guard.js";

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.post("/signup", mailvettedGuard(), (req, res) => {
  // Only reached when the address is acceptable.
  res.status(201).json({ created: req.body.email });
});

app.listen(process.env.PORT || 3000);
