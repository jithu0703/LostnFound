import Message from "../models/Message.js";
import Post from "../models/Post.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { createMessage, MessageInputError } from "../services/createMessage.js";

// Keep stored messages for retention, but expose only threads with a current listing and peer.
const visibleConversationStages = [
  {
    $lookup: {
      from: 'users',
      localField: '_id.otherUser',
      foreignField: '_id',
      as: 'userInfo',
    },
  },
  { $unwind: '$userInfo' },
  {
    $lookup: {
      from: 'posts',
      localField: '_id.postId',
      foreignField: '_id',
      as: 'postInfo',
    },
  },
  { $unwind: '$postInfo' },
];

// Send a new message (HTTP fallback or direct)
export const sendMessage = async (req, res) => {
  try {
    const newMessage = await createMessage(req.user._id, req.body);
    res.status(201).json(newMessage);
  } catch (error) {
    if (error instanceof MessageInputError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error(error);
    res.status(500).json({ message: "Error sending message" });
  }
};

// Get a list of all conversations for the current user
export const getConversations = async (req, res) => {
  try {
    const myId = req.user._id;

    // Aggregation to find unique (otherUser, postId) pairs
    const conversations = await Message.aggregate([
      {
        $match: {
          $or: [{ senderId: myId }, { receiverId: myId }]
        }
      },
      {
        $sort: { createdAt: -1 }
      },
      {
        $group: {
          _id: {
            postId: "$postId",
            otherUser: {
              $cond: [
                { $eq: ["$senderId", myId] },
                "$receiverId",
                "$senderId"
              ]
            }
          },
          lastMessage: { $first: "$$ROOT" },
          unreadCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$receiverId", myId] },
                    { $eq: ["$isRead", false] }
                  ]
                },
                1,
                0
              ]
            }
          }
        }
      },
      ...visibleConversationStages,
      {
        $project: {
          _id: 0,
          postId: "$_id.postId",
          otherUser: {
            _id: "$userInfo._id",
            name: "$userInfo.name"
          },
          postTitle: "$postInfo.itemName",
          postImage: "$postInfo.imageUrl",
          lastMessageText: "$lastMessage.messageText",
          lastMessageDate: "$lastMessage.createdAt",
          unreadCount: 1
        }
      },
      {
        $sort: { lastMessageDate: -1 }
      }
    ]);

    res.json(conversations);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching conversations" });
  }
};

// Get unread count for Navbar notification dot
export const getUnreadCount = async (req, res) => {
  try {
    const myId = req.user._id;
    const [result] = await Message.aggregate([
      { $match: { receiverId: myId, isRead: false } },
      { $group: { _id: { postId: '$postId', otherUser: '$senderId' }, unread: { $sum: 1 } } },
      ...visibleConversationStages,
      { $group: { _id: null, count: { $sum: '$unread' } } },
    ]);
    res.json({ count: result?.count ?? 0 });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching unread count" });
  }
};

const markMessagesRead = (postId, senderId, receiverId, ids) => Message.updateMany(
  { _id: { $in: ids }, postId, senderId, receiverId, isRead: false },
  { $set: { isRead: true } },
);

export const markConversationRead = async (req, res) => {
  const { postId, userId } = req.params;
  const ids = req.body?.messageIds;
  if (!mongoose.isObjectIdOrHexString(postId) || !mongoose.isObjectIdOrHexString(userId) ||
      !Array.isArray(ids) || ids.length < 1 || ids.length > 100 || !ids.every(mongoose.isObjectIdOrHexString)) {
    return res.status(400).json({ message: 'Invalid message selection' });
  }

  try {
    await markMessagesRead(postId, userId, req.user._id, ids);
    res.status(204).end();
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error marking messages as read' });
  }
};

// Get message history and mark as read
export const getMessages = async (req, res) => {
  try {
    const myId = req.user._id;
    const { postId, userId } = req.params;
    if (!mongoose.isObjectIdOrHexString(postId) || !mongoose.isObjectIdOrHexString(userId)) {
      return res.status(400).json({ message: 'Invalid conversation' });
    }

    const [post, peer] = await Promise.all([Post.exists({ _id: postId }), User.exists({ _id: userId })]);
    if (!post || !peer) {
      return res.status(404).json({ message: 'Conversation no longer available' });
    }

    // Fetch messages
    const messages = await Message.find({
      postId,
      $or: [
        { senderId: myId, receiverId: userId },
        { senderId: userId, receiverId: myId }
      ]
    }).sort({ createdAt: 1 });

    const incoming = messages.filter((message) => !message.isRead && message.receiverId.equals(myId));
    if (incoming.length) {
      await markMessagesRead(postId, userId, myId, incoming.map((message) => message._id));
      for (const message of incoming) message.isRead = true;
    }

    res.json(messages);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching messages" });
  }
};
