// server/services/changeStream.service.js
const mongoose = require("mongoose");
const { ALLOWED_COLLECTIONS } = require("../config/changeStream.config");
// const springVerifyService = require("./springVerify.service");
const verificationTriggerService = require("./verificationTrigger.service");
const deploymentHeartbeat = require("./deploymentHeartbeat.service");

function isApplicationRestricted() {
  return deploymentHeartbeat.getStatus().restricted;
}

/**
 * Initializes MongoDB Change Streams
 */
const initChangeStreams = (io) => {
  if (!io) {
    console.error("[ChangeStream] Socket.IO instance missing");
    return;
  }

  console.log("[ChangeStream] Starting global MongoDB watcher...");

  const db = mongoose.connection.db;

  const changeStream = db.watch([], { fullDocument: "updateLookup" });

  changeStream.on("change", (change) => {
    handleStreamChange(io, change);
  });

  changeStream.on("error", (err) => {
    console.error("[ChangeStream] Error:", err);
  });
};

/**
 * Handle change event
 */
const handleStreamChange = (io, change) => {
  if (isApplicationRestricted()) return;
  const collectionName = change.ns?.coll;
  const operationType = change.operationType;

  if (!collectionName) return;

  // FILTER COLLECTIONS
  if (!ALLOWED_COLLECTIONS.has(collectionName)) {
    return;
  }

  if (!["insert", "update", "replace", "delete"].includes(operationType)) {
    return;
  }

  const payload = {
    operation: operationType,
    collection: collectionName,
    recordId: change.documentKey?._id || null,
    fullDocument: change.fullDocument || null,
    updateDescription: change.updateDescription || null,
  };

  console.log(`[ChangeStream] ${collectionName} → ${operationType}`);

  io.emit("record:update", payload);
  io.emit(`${collectionName}:update`, payload);

  // Threshold logic
  // if (operationType === "insert") {
  //   springVerifyService.checkThresholdAndTrigger();
  // }

  // Threshold logic
  if (operationType === "insert" || operationType === "update") {
    verificationTriggerService.checkThresholdAndTrigger().catch((error) => {
      console.error("[ChangeStream] Verification trigger failed:", error);
    });
  }
};

module.exports = {
  initChangeStreams,
};
