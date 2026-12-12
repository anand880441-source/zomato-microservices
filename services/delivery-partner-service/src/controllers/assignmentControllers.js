const mongoose = require("mongoose");
const DeliveryPartner = require("../models/DeliveryPartner");
const DeliveryAssignment = require("../models/DeliveryAssignment");
const publishToQueue = require("../rabbitmq/publisher");
const { DELIVERY_STATUS_EVENTS_QUEUE } = require("../rabbitmq/connection");

const publishStatusEvent = (assignment) => {
  try {
    publishToQueue(DELIVERY_STATUS_EVENTS_QUEUE, {
      type: "DELIVERY_STATUS_UPDATED",
      orderId: assignment.orderId,
      status: assignment.status,
      partnerId: assignment.partnerId ? assignment.partnerId.toString() : null,
      partnerName: assignment.partnerName,
    });
  } catch (error) {
    console.error("Delivery status event publishing failed:", error.message);
  }
};

const setAvailability = async (req, res) => {
  try {
    const { isOnline } = req.body;

    if (typeof isOnline !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isOnline must be true or false.",
      });
    }

    const partner = await DeliveryPartner.findByIdAndUpdate(
      req.partner.id,
      { $set: { isOnline } },
      { new: true },
    ).select("-password");

    if (!partner) {
      return res.status(404).json({
        success: false,
        message: "Delivery partner not found!",
      });
    }

    return res.status(200).json({
      success: true,
      message: `You are now ${partner.isOnline ? "online" : "offline"}.`,
      partner,
    });
  } catch (err) {
    console.error("Set availability failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getAvailableAssignments = async (req, res) => {
  try {
    const assignments = await DeliveryAssignment.find({
      status: "AVAILABLE",
    }).sort({ createdAt: 1 });

    return res.status(200).json({
      success: true,
      assignments,
    });
  } catch (err) {
    console.error("Get available assignments failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getMyAssignments = async (req, res) => {
  try {
    const assignments = await DeliveryAssignment.find({
      partnerId: req.partner.id,
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      assignments,
    });
  } catch (err) {
    console.error("Get my assignments failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const acceptAssignment = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid assignment id!",
      });
    }

    const partner = await DeliveryPartner.findById(req.partner.id);

    if (!partner) {
      return res.status(404).json({
        success: false,
        message: "Delivery partner not found!",
      });
    }

    if (!partner.isOnline) {
      return res.status(400).json({
        success: false,
        message: "Go online before accepting an order.",
      });
    }

    const assignment = await DeliveryAssignment.findOneAndUpdate(
      { _id: id, status: "AVAILABLE", partnerId: null },
      {
        $set: {
          status: "ACCEPTED",
          partnerId: partner._id,
          partnerName: partner.name,
        },
      },
      { new: true },
    );

    if (!assignment) {
      return res.status(409).json({
        success: false,
        message: "This order is no longer available.",
      });
    }

    publishStatusEvent(assignment);

    return res.status(200).json({
      success: true,
      message: "Order accepted successfully!",
      assignment,
    });
  } catch (err) {
    console.error("Accept assignment failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const pickupAssignment = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid assignment id!",
      });
    }

    const assignment = await DeliveryAssignment.findOneAndUpdate(
      { _id: id, status: "ACCEPTED", partnerId: req.partner.id },
      { $set: { status: "PICKED_UP" } },
      { new: true },
    );

    if (!assignment) {
      return res.status(409).json({
        success: false,
        message: "Order must be accepted by you before pickup.",
      });
    }

    publishStatusEvent(assignment);

    return res.status(200).json({
      success: true,
      message: "Order picked up successfully!",
      assignment,
    });
  } catch (err) {
    console.error("Pickup assignment failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const deliverAssignment = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid assignment id!",
      });
    }

    const assignment = await DeliveryAssignment.findOneAndUpdate(
      { _id: id, status: "PICKED_UP", partnerId: req.partner.id },
      { $set: { status: "DELIVERED" } },
      { new: true },
    );

    if (!assignment) {
      return res.status(409).json({
        success: false,
        message: "Order must be picked up before delivery.",
      });
    }

    await DeliveryPartner.findByIdAndUpdate(req.partner.id, {
      $inc: { totalDeliveries: 1 },
    });

    publishStatusEvent(assignment);

    return res.status(200).json({
      success: true,
      message: "Order delivered successfully!",
      assignment,
    });
  } catch (err) {
    console.error("Deliver assignment failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = {
  setAvailability,
  getAvailableAssignments,
  getMyAssignments,
  acceptAssignment,
  pickupAssignment,
  deliverAssignment,
};
