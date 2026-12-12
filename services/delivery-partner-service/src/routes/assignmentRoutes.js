const express = require("express");
const {
  setAvailability,
  getAvailableAssignments,
  getMyAssignments,
  acceptAssignment,
  pickupAssignment,
  deliverAssignment,
} = require("../controllers/assignmentControllers");
const auth = require("../middleware/auth");

const router = express.Router();

router.patch("/partners/status", auth, setAvailability);

router.get("/assignments/available", auth, getAvailableAssignments);
router.get("/assignments/my", auth, getMyAssignments);

router.post("/assignments/:id/accept", auth, acceptAssignment);
router.post("/assignments/:id/pickup", auth, pickupAssignment);
router.post("/assignments/:id/deliver", auth, deliverAssignment);

module.exports = router;
