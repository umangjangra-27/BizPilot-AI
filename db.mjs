import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
export async function connect(test = false) {
  let uri = test ? "" : process.env.MONGODB_URI,
    local;
  if (!uri) {
    if (!test && process.env.NODE_ENV === "production")
      throw Error("MONGODB_URI required");
    const { MongoMemoryServer } = await import("mongodb-memory-server-core");
    if (!test) await mkdir(".data", { recursive: true });
    local = await MongoMemoryServer.create({
      binary: {
        downloadDir: resolve(".mongo"),
        ...(existsSync(".mongo/mongod.exe")
          ? { systemBinary: resolve(".mongo/mongod.exe"), version: "7.0.14" }
          : { version: process.env.MONGOMS_VERSION || "8.0.12" }),
      },
      instance: test
        ? {}
        : { dbPath: resolve(".data"), storageEngine: "wiredTiger" },
    });
    uri = local.getUri("bizpilot");
  }
  await mongoose.connect(uri);
  return async () => {
    await mongoose.disconnect();
    await local?.stop({ doCleanup: test });
  };
}
export const User = mongoose.model("User", {
  email: { type: String, unique: true },
  name: String,
  password: String,
  business: String,
  budget: { type: Number, default: 0 },
  members: [String],
  customer: String,
  pro: Boolean,
  verified: Boolean,
  resetHash: String,
  resetExpiry: Date,
  verifyHash: String,
  verifyExpiry: Date,
  usage: { type: Number, default: 0 },
});
export const Session = mongoose.model("Session", {
  token: { type: String, unique: true },
  user: String,
  expires: { type: Date, expires: 0 },
});
export const Item = mongoose.model(
  "Item",
  new mongoose.Schema(
    {
      owner: { type: String, index: true },
      kind: String,
      title: String,
      body: String,
      date: String,
      amount: Number,
      status: String,
      priority: String,
      project: String,
      assignee: String,
      file: String,
      mime: String,
      sources: [String],
      turns: [{ prompt: String, answer: String, files: [String] }],
    },
    { timestamps: true },
  ),
);
