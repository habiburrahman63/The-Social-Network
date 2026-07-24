var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// server/api-entry.ts
var api_entry_exports = {};
__export(api_entry_exports, {
  default: () => api_entry_default,
  handler: () => handler
});
module.exports = __toCommonJS(api_entry_exports);
var import_express3 = __toESM(require("express"), 1);
var import_cors = __toESM(require("cors"), 1);

// server/db.ts
var import_fs = __toESM(require("fs"), 1);
var import_path = __toESM(require("path"), 1);
var import_bcryptjs = __toESM(require("bcryptjs"), 1);
var import_mongoose = __toESM(require("mongoose"), 1);
var DB_FILE = import_path.default.join(process.cwd(), "db.json");
var MONGO_URI = process.env.MONGODB_URI || "mongodb+srv://book:8rQdWpopgn47u62l@cluster0.giyzaxu.mongodb.net/book?appName=Cluster0";
var dbCache = null;
var StateSchema = new import_mongoose.default.Schema({
  key: { type: String, required: true, unique: true },
  data: { type: import_mongoose.default.Schema.Types.Mixed, required: true }
}, { timestamps: true });
var StateModel = import_mongoose.default.models.State || import_mongoose.default.model("State", StateSchema);
async function initMongoDB() {
  try {
    if (import_mongoose.default.connection.readyState === 1) {
      if (!dbCache) {
        const stateDoc2 = await StateModel.findOne({ key: "database_state" });
        if (stateDoc2 && stateDoc2.data) {
          dbCache = stateDoc2.data;
        } else {
          dbCache = generateSeeds();
          await StateModel.updateOne({ key: "database_state" }, { $set: { data: dbCache } }, { upsert: true });
        }
      }
      return;
    }
    console.log("Connecting to MongoDB Atlas...");
    await import_mongoose.default.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 5e3,
      connectTimeoutMS: 5e3
    });
    console.log("MongoDB connected successfully!");
    const fetchStateWithTimeout = Promise.race([
      StateModel.findOne({ key: "database_state" }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("MongoDB query timed out after 5s")), 5e3))
    ]);
    const stateDoc = await fetchStateWithTimeout;
    if (stateDoc && stateDoc.data) {
      console.log("Successfully loaded state from MongoDB!");
      dbCache = stateDoc.data;
    } else {
      console.log("No existing state doc in MongoDB. Generating seeds...");
      dbCache = generateSeeds();
      const newState = new StateModel({
        key: "database_state",
        data: dbCache
      });
      await newState.save();
      console.log("Initialized and saved seeded database state to MongoDB!");
    }
  } catch (err) {
    console.error("MongoDB initialization notice, falling back to local database:", err?.message || err);
    if (!dbCache) {
      dbCache = loadDatabase();
    }
  }
  if (dbCache) {
    let changed = false;
    if (dbCache.users) {
      const admin = dbCache.users.find((u) => u.id === "usr-admin");
      if (admin) {
        const adminAvatar = "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=500";
        if (!admin.profilePic || admin.profilePic === "/admin_profile_pic.jpg") {
          admin.profilePic = adminAvatar;
          changed = true;
        }
        if (admin.username !== "System Admin") {
          admin.username = "System Admin";
          changed = true;
        }
      }
    }
    if (dbCache.events) {
      dbCache.events.forEach((evt, idx) => {
        if (!evt.mediaUrl) {
          evt.mediaUrl = idx % 2 === 0 ? "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600" : "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=600";
          changed = true;
        }
      });
    }
    if (changed) {
      console.log("Force updated dbCache details!");
      await saveDatabase();
    }
  }
}
function loadDatabase() {
  if (dbCache) return dbCache;
  if (import_fs.default.existsSync(DB_FILE)) {
    try {
      const raw = import_fs.default.readFileSync(DB_FILE, "utf-8");
      dbCache = JSON.parse(raw);
      return dbCache;
    } catch (e) {
      console.error("Error reading db.json, generating default database...", e);
    }
  }
  dbCache = generateSeeds();
  saveDatabase();
  return dbCache;
}
async function saveDatabase() {
  if (!dbCache) return;
  try {
    try {
      import_fs.default.writeFileSync(DB_FILE, JSON.stringify(dbCache, null, 2), "utf-8");
    } catch (_fsErr) {
    }
    if (import_mongoose.default.connection.readyState >= 1) {
      await StateModel.updateOne(
        { key: "database_state" },
        { $set: { data: dbCache } },
        { upsert: true }
      );
    }
  } catch (e) {
    console.error("Failed to write database:", e);
  }
}
function generateSeeds() {
  const salt = import_bcryptjs.default.genSaltSync(10);
  const hashedDefaultPassword = import_bcryptjs.default.hashSync("password123", salt);
  const users = [
    {
      id: "usr-admin",
      username: "System Admin",
      email: "admin@social.com",
      passwordHash: hashedDefaultPassword,
      profilePic: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=500",
      coverPhoto: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800",
      bio: "Platform System Administrator & Lead Architect",
      work: "Staff Engineer at SocialCorp",
      education: "Stanford University",
      city: "Palo Alto, CA",
      hometown: "San Francisco, CA",
      relationship: "Married",
      website: "https://social.com",
      phone: "+1 (555) 123-4567",
      birthday: "1990-05-15",
      gender: "Male",
      socialLinks: {
        twitter: "https://twitter.com/admin",
        github: "https://github.com/admin"
      },
      intro: "Building the future of decentralized social networks.",
      featuredPhotos: [
        "https://images.unsplash.com/photo-1519389950473-47ba0277781c?w=300",
        "https://images.unsplash.com/photo-1531297484001-80022131f5a1?w=300"
      ],
      friendsCount: 4,
      friends: ["usr-jane", "usr-john", "usr-alex", "usr-sarah"],
      followers: ["usr-jane", "usr-john", "usr-alex", "usr-sarah", "usr-bruce"],
      following: ["usr-jane", "usr-john", "usr-alex", "usr-sarah"],
      postsCount: 2,
      visibility: "Public",
      verifyBadge: true,
      loginHistory: [
        { timestamp: (/* @__PURE__ */ new Date()).toISOString(), device: "Chrome / Windows", ip: "127.0.0.1", status: "success" }
      ],
      failedLoginAttempts: 0,
      isLocked: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "usr-jane",
      username: "Jane Smith",
      email: "jane@social.com",
      passwordHash: hashedDefaultPassword,
      profilePic: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
      coverPhoto: "https://images.unsplash.com/photo-1447752875215-b2761acb3c5d?w=800",
      bio: "Creative Director and nature photographer",
      work: "Director at PixelVibe Studio",
      education: "Rhode Island School of Design",
      city: "Portland, OR",
      hometown: "Seattle, WA",
      relationship: "In a relationship",
      website: "https://pixelvibe.com",
      birthday: "1993-11-22",
      gender: "Female",
      socialLinks: {
        instagram: "https://instagram.com/janesmith"
      },
      intro: "Chasing golden hours & scenic layouts.",
      featuredPhotos: [
        "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=300",
        "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=300"
      ],
      friendsCount: 3,
      friends: ["usr-admin", "usr-john", "usr-alex"],
      followers: ["usr-admin", "usr-john", "usr-alex"],
      following: ["usr-admin", "usr-john", "usr-alex"],
      postsCount: 1,
      visibility: "Public",
      verifyBadge: true,
      loginHistory: [],
      failedLoginAttempts: 0,
      isLocked: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "usr-john",
      username: "John Doe",
      email: "john@social.com",
      passwordHash: hashedDefaultPassword,
      profilePic: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150",
      coverPhoto: "https://images.unsplash.com/photo-1472214222541-d510753a4907?w=800",
      bio: "Avid traveler, coffee enthusiast, and tech blogger",
      work: "Tech Writer at TechRadar",
      education: "NYU",
      city: "Brooklyn, NY",
      hometown: "Boston, MA",
      relationship: "Single",
      birthday: "1991-02-10",
      gender: "Male",
      friendsCount: 3,
      friends: ["usr-admin", "usr-jane", "usr-alex"],
      followers: ["usr-admin", "usr-jane", "usr-alex"],
      following: ["usr-admin", "usr-jane", "usr-alex"],
      postsCount: 1,
      visibility: "Public",
      verifyBadge: false,
      loginHistory: [],
      failedLoginAttempts: 0,
      isLocked: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "usr-alex",
      username: "Alex Johnson",
      email: "alex@social.com",
      passwordHash: hashedDefaultPassword,
      profilePic: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150",
      coverPhoto: "https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=800",
      bio: "Mountain climber, adventurer and UI wizard",
      work: "Senior UI/UX at Figma",
      education: "UC Berkeley",
      city: "San Francisco, CA",
      hometown: "Denver, CO",
      relationship: "Single",
      birthday: "1992-08-04",
      gender: "Male",
      friendsCount: 3,
      friends: ["usr-admin", "usr-jane", "usr-john"],
      followers: ["usr-admin", "usr-jane", "usr-john"],
      following: ["usr-admin", "usr-jane", "usr-john"],
      postsCount: 1,
      visibility: "Public",
      verifyBadge: false,
      loginHistory: [],
      failedLoginAttempts: 0,
      isLocked: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "usr-sarah",
      username: "Sarah Connor",
      email: "sarah@social.com",
      passwordHash: hashedDefaultPassword,
      profilePic: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150",
      coverPhoto: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800",
      bio: "Preparing for the future. Fitness enthusiast.",
      work: "Security Specialist",
      education: "None of your business",
      city: "Los Angeles, CA",
      hometown: "Los Angeles, CA",
      relationship: "Single",
      birthday: "1984-11-10",
      gender: "Female",
      friendsCount: 1,
      friends: ["usr-admin"],
      followers: ["usr-admin"],
      following: ["usr-admin"],
      postsCount: 0,
      visibility: "Friends",
      verifyBadge: false,
      loginHistory: [],
      failedLoginAttempts: 0,
      isLocked: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "usr-bruce",
      username: "Bruce Wayne",
      email: "bruce@social.com",
      passwordHash: hashedDefaultPassword,
      profilePic: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=150",
      coverPhoto: "https://images.unsplash.com/photo-1518770660439-4636190af475?w=800",
      bio: "Philanthropist, Tech Investor, Night Owl.",
      work: "CEO at Wayne Enterprises",
      education: "Princeton University",
      city: "Gotham City",
      hometown: "Gotham City",
      relationship: "It's complicated",
      website: "https://waynecorp.com",
      birthday: "1980-04-17",
      gender: "Male",
      friendsCount: 0,
      friends: [],
      followers: [],
      following: ["usr-admin"],
      postsCount: 0,
      visibility: "Public",
      verifyBadge: true,
      loginHistory: [],
      failedLoginAttempts: 0,
      isLocked: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  ];
  const posts = [
    {
      id: "pst-1",
      userId: "usr-admin",
      username: "admin",
      userAvatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
      verifyBadge: true,
      text: "Welcome to our brand new social network built on a highly optimized, full-stack architecture! \u{1F4BB}\u{1F680} Check out the responsive UI, native dark mode, high-fidelity widgets, stories, real-time messenger and admin panel!",
      mediaUrls: ["https://images.unsplash.com/photo-1551434678-e076c223a692?w=800"],
      mediaType: "image",
      feeling: "excited",
      location: "Silicon Valley",
      privacy: "Public",
      createdAt: new Date(Date.now() - 36e5 * 2).toISOString(),
      // 2 hours ago
      reactions: {
        "usr-jane": "love",
        "usr-john": "like",
        "usr-alex": "like"
      },
      comments: [
        {
          id: "cmt-1",
          userId: "usr-jane",
          username: "Jane Smith",
          userAvatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
          text: "This UI is super clean! Stunned by the soft shadows and transitions.",
          createdAt: new Date(Date.now() - 36e5 * 1.8).toISOString(),
          replies: [
            {
              id: "rpl-1",
              userId: "usr-admin",
              username: "admin",
              userAvatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
              text: "Thanks Jane! Put a lot of effort into CSS layout and micro-animations.",
              createdAt: new Date(Date.now() - 36e5 * 1.5).toISOString(),
              reactions: { "usr-jane": "like" }
            }
          ],
          reactions: {
            "usr-admin": "like",
            "usr-alex": "love"
          }
        },
        {
          id: "cmt-2",
          userId: "usr-john",
          username: "John Doe",
          userAvatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150",
          text: "Does this support real-time chat yet? \u{1F440}",
          createdAt: new Date(Date.now() - 36e5 * 1.2).toISOString(),
          replies: [
            {
              id: "rpl-2",
              userId: "usr-admin",
              username: "admin",
              userAvatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
              text: "Yes! Real-time message exchange, typing indicators and online statuses are fully connected!",
              createdAt: new Date(Date.now() - 36e5 * 1.1).toISOString(),
              reactions: { "usr-john": "wow" }
            }
          ],
          reactions: { "usr-admin": "like" }
        }
      ],
      hashtags: ["social", "launch", "tech"]
    },
    {
      id: "pst-2",
      userId: "usr-jane",
      username: "Jane Smith",
      userAvatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
      verifyBadge: true,
      text: "Had an amazing photo session early this morning in the Columbia River Gorge. The fog was rolling perfectly over the peaks. Nature never fails to inspire!",
      mediaUrls: ["https://images.unsplash.com/photo-1447752875215-b2761acb3c5d?w=800"],
      mediaType: "image",
      feeling: "peaceful",
      location: "Columbia River Gorge",
      privacy: "Public",
      createdAt: new Date(Date.now() - 36e5 * 5).toISOString(),
      // 5 hours ago
      reactions: {
        "usr-admin": "love",
        "usr-john": "like"
      },
      comments: [
        {
          id: "cmt-3",
          userId: "usr-admin",
          username: "admin",
          userAvatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
          text: "Absolutely breathtaking, Jane! Post this to the Photography Group!",
          createdAt: new Date(Date.now() - 36e5 * 4.5).toISOString(),
          replies: []
        }
      ]
    },
    {
      id: "pst-3",
      userId: "usr-john",
      username: "John Doe",
      userAvatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150",
      text: "Just finished brewing a fresh batch of Ethiopian Yirgacheffe beans using the V60 method. The floral and jasmine notes are absolutely on point today. \u2615\uFE0F",
      mediaUrls: ["https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=800"],
      mediaType: "image",
      feeling: "blessed",
      location: "Brooklyn, NY",
      privacy: "Public",
      createdAt: new Date(Date.now() - 36e5 * 8).toISOString(),
      // 8 hours ago
      reactions: {
        "usr-jane": "like",
        "usr-admin": "haha"
      },
      comments: []
    }
  ];
  const messages = [
    {
      id: "msg-1",
      senderId: "usr-jane",
      receiverId: "usr-admin",
      text: "Hey admin, are you there? Wanted to ask about the theme customizer.",
      isRead: true,
      isDelivered: true,
      createdAt: new Date(Date.now() - 36e5).toISOString()
    },
    {
      id: "msg-2",
      senderId: "usr-admin",
      receiverId: "usr-jane",
      text: "Hey Jane! Yes, the customizer supports instant toggle for Dark Mode and theme settings instantly.",
      isRead: true,
      isDelivered: true,
      createdAt: new Date(Date.now() - 36e5 + 12e4).toISOString()
    },
    {
      id: "msg-3",
      senderId: "usr-jane",
      receiverId: "usr-admin",
      text: "Awesome, looks super smooth!",
      isRead: false,
      isDelivered: true,
      createdAt: new Date(Date.now() - 36e5 + 3e5).toISOString()
    }
  ];
  const notifications = [
    {
      id: "ntf-1",
      recipientId: "usr-admin",
      senderId: "usr-jane",
      senderName: "Jane Smith",
      senderAvatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
      type: "like",
      message: "liked your post about the new network launch",
      isRead: false,
      createdAt: new Date(Date.now() - 6e5).toISOString(),
      // 10m ago
      relatedId: "pst-1"
    },
    {
      id: "ntf-2",
      recipientId: "usr-admin",
      senderId: "usr-john",
      senderName: "John Doe",
      senderAvatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150",
      type: "comment",
      message: 'commented on your post: "Does this support real-time chat yet?..."',
      isRead: false,
      createdAt: new Date(Date.now() - 12e5).toISOString(),
      // 20m ago
      relatedId: "pst-1"
    }
  ];
  const pages = [
    {
      id: "pg-1",
      name: "PixelVibe Studio",
      category: "Design & Tech",
      coverPhoto: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800",
      profilePic: "https://images.unsplash.com/photo-1560179707-f14e90ef3623?w=150",
      bio: "Crafting stunning graphics, modern typography, and pixel-perfect interactions for brands worldwide.",
      creatorId: "usr-jane",
      followersCount: 1540,
      followers: ["usr-admin", "usr-john", "usr-alex"],
      posts: [],
      invitees: [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "pg-2",
      name: "Gourmet Bytes",
      category: "Food & Cooking",
      coverPhoto: "https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=800",
      profilePic: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=150",
      bio: "Weekly recipes, technical cooking guidelines, and culinary design.",
      creatorId: "usr-john",
      followersCount: 820,
      followers: ["usr-admin", "usr-jane"],
      posts: [],
      invitees: [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  ];
  const groups = [
    {
      id: "grp-1",
      name: "Tech Innovators",
      privacy: "public",
      coverPhoto: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800",
      description: "A global collective of software engineers, AI developers, product owners and tech bloggers sharing the latest advancements.",
      creatorId: "usr-admin",
      members: ["usr-admin", "usr-jane", "usr-john", "usr-alex"],
      admins: ["usr-admin"],
      moderators: ["usr-jane"],
      posts: [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "grp-2",
      name: "Outdoor Explorers & Hikers",
      privacy: "public",
      coverPhoto: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800",
      description: "Find your trail! Sharing hiking itineraries, safety equipment lists, and breathtaking scenic captures.",
      creatorId: "usr-alex",
      members: ["usr-alex", "usr-jane", "usr-john", "usr-admin"],
      admins: ["usr-alex"],
      moderators: [],
      posts: [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  ];
  const stories = [
    {
      id: "str-1",
      userId: "usr-jane",
      username: "Jane Smith",
      userAvatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
      mediaUrl: "https://images.unsplash.com/photo-1502082553048-f009c37129b9?w=400",
      type: "image",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      seenBy: ["usr-admin"]
    },
    {
      id: "str-2",
      userId: "usr-alex",
      username: "Alex Johnson",
      userAvatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150",
      mediaUrl: "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?w=400",
      type: "image",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      seenBy: []
    }
  ];
  const marketplace = [
    {
      id: "mkt-1",
      title: "Ergonomic Standing Desk (MINT)",
      description: "Sturdy standing desk, programmable electric adjustment, dual-motor. Moving and can't take it with me. Retails for $450.",
      price: 180,
      category: "Electronics & Office",
      mediaUrls: ["https://images.unsplash.com/photo-1595515106969-1ce29566ff1c?w=600"],
      sellerId: "usr-alex",
      sellerName: "Alex Johnson",
      sellerAvatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150",
      location: "San Francisco, CA",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "mkt-2",
      title: "Fujifilm X-T30 Mirrorless Camera Body",
      description: "Fuji color science! Body is in excellent condition, includes two batteries, strap, and original box. 26.1MP APS-C sensor.",
      price: 650,
      category: "Hobbies & Cameras",
      mediaUrls: ["https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=600"],
      sellerId: "usr-jane",
      sellerName: "Jane Smith",
      sellerAvatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
      location: "Portland, OR",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  ];
  const events = [
    {
      id: "evt-1",
      title: "Annual Silicon Valley DevSummit",
      description: "Connect with 500+ builders, founders, and engineers. Covers React 19, serverless edge networks, vector embedding models, and custom agents.",
      date: "2026-08-25T09:00:00.000Z",
      location: "San Jose Convention Center, CA",
      creatorId: "usr-admin",
      creatorName: "admin",
      interested: ["usr-jane", "usr-john"],
      attending: ["usr-admin", "usr-alex"],
      invitees: ["usr-sarah"],
      calendarReminder: true,
      mediaUrl: "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    {
      id: "evt-2",
      title: "Columbia Gorge Sunset Hike",
      description: "Moderate 4-mile loop hike followed by standard camp networking at the overlook point. Meet at Trailhead B.",
      date: "2026-07-20T17:30:00.000Z",
      location: "Columbia Gorge Trailhead B",
      creatorId: "usr-jane",
      creatorName: "Jane Smith",
      interested: ["usr-admin", "usr-john"],
      attending: ["usr-jane", "usr-alex"],
      invitees: [],
      calendarReminder: false,
      mediaUrl: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=600",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  ];
  const reports = [];
  const settings = {
    siteName: "SocialSpace",
    maintenanceMode: false,
    allowSignups: true,
    defaultTheme: "light"
  };
  return {
    users,
    posts,
    messages,
    notifications,
    pages,
    groups,
    stories,
    marketplace,
    events,
    reports,
    settings
  };
}
var db = {
  getUsers: () => loadDatabase().users,
  getUserById: (id) => loadDatabase().users.find((u) => u.id === id),
  getUserByEmail: (email) => loadDatabase().users.find((u) => u.email.toLowerCase() === email.toLowerCase()),
  saveUser: (user) => {
    const data = loadDatabase();
    const idx = data.users.findIndex((u) => u.id === user.id);
    if (idx !== -1) {
      data.users[idx] = user;
    } else {
      data.users.push(user);
    }
    saveDatabase();
  },
  getPosts: () => loadDatabase().posts,
  getPostById: (id) => loadDatabase().posts.find((p) => p.id === id),
  savePost: (post) => {
    const data = loadDatabase();
    const idx = data.posts.findIndex((p) => p.id === post.id);
    if (idx !== -1) {
      data.posts[idx] = post;
    } else {
      data.posts.unshift(post);
    }
    saveDatabase();
  },
  deletePost: (id) => {
    const data = loadDatabase();
    data.posts = data.posts.filter((p) => p.id !== id);
    saveDatabase();
  },
  getMessages: () => loadDatabase().messages,
  saveMessage: (msg) => {
    const data = loadDatabase();
    data.messages.push(msg);
    saveDatabase();
  },
  updateMessage: (msg) => {
    const data = loadDatabase();
    const idx = data.messages.findIndex((m) => m.id === msg.id);
    if (idx !== -1) {
      data.messages[idx] = msg;
      saveDatabase();
    }
  },
  getNotifications: () => loadDatabase().notifications,
  saveNotification: (notif) => {
    const data = loadDatabase();
    const senderId = notif.senderId;
    const recipientId = notif.recipientId;
    if (senderId && recipientId) {
      const sender = data.users.find((u) => u.id === senderId);
      const recipient = data.users.find((u) => u.id === recipientId);
      if (sender && recipient) {
        const senderBlocked = sender.blockedUsers || [];
        const recipientBlocked = recipient.blockedUsers || [];
        if (senderBlocked.includes(recipientId) || recipientBlocked.includes(senderId)) {
          return;
        }
      }
    }
    data.notifications.unshift(notif);
    saveDatabase();
  },
  updateNotification: (notif) => {
    const data = loadDatabase();
    const idx = data.notifications.findIndex((n) => n.id === notif.id);
    if (idx !== -1) {
      data.notifications[idx] = notif;
      saveDatabase();
    }
  },
  deleteNotification: (id) => {
    const data = loadDatabase();
    data.notifications = data.notifications.filter((n) => n.id !== id);
    saveDatabase();
  },
  clearAllNotifications: (recipientId) => {
    const data = loadDatabase();
    data.notifications = data.notifications.filter((n) => n.recipientId !== recipientId);
    saveDatabase();
  },
  getPages: () => loadDatabase().pages,
  savePage: (page) => {
    const data = loadDatabase();
    const idx = data.pages.findIndex((p) => p.id === page.id);
    if (idx !== -1) {
      data.pages[idx] = page;
    } else {
      data.pages.push(page);
    }
    saveDatabase();
  },
  getGroups: () => loadDatabase().groups,
  saveGroup: (group) => {
    const data = loadDatabase();
    const idx = data.groups.findIndex((g) => g.id === group.id);
    if (idx !== -1) {
      data.groups[idx] = group;
    } else {
      data.groups.push(group);
    }
    saveDatabase();
  },
  getStories: () => loadDatabase().stories,
  saveStory: (story) => {
    const data = loadDatabase();
    data.stories.unshift(story);
    saveDatabase();
  },
  updateStory: (story) => {
    const data = loadDatabase();
    const idx = data.stories.findIndex((s) => s.id === story.id);
    if (idx !== -1) {
      data.stories[idx] = story;
      saveDatabase();
    }
  },
  getMarketplace: () => loadDatabase().marketplace,
  saveMarketplace: (item) => {
    const data = loadDatabase();
    const idx = data.marketplace.findIndex((m) => m.id === item.id);
    if (idx !== -1) {
      data.marketplace[idx] = item;
    } else {
      data.marketplace.unshift(item);
    }
    saveDatabase();
  },
  deleteMarketplace: (id) => {
    const data = loadDatabase();
    data.marketplace = data.marketplace.filter((m) => m.id !== id);
    saveDatabase();
  },
  getEvents: () => loadDatabase().events,
  saveEvent: (event) => {
    const data = loadDatabase();
    const idx = data.events.findIndex((e) => e.id === event.id);
    if (idx !== -1) {
      data.events[idx] = event;
    } else {
      data.events.push(event);
    }
    saveDatabase();
  },
  getReports: () => loadDatabase().reports,
  saveReport: (report) => {
    const data = loadDatabase();
    data.reports.unshift(report);
    saveDatabase();
  },
  updateReport: (report) => {
    const data = loadDatabase();
    const idx = data.reports.findIndex((r) => r.id === report.id);
    if (idx !== -1) {
      data.reports[idx] = report;
      saveDatabase();
    }
  },
  getSettings: () => loadDatabase().settings,
  saveSettings: (settings) => {
    const data = loadDatabase();
    data.settings = settings;
    saveDatabase();
  },
  getVerificationCode: (email) => {
    const data = loadDatabase();
    return data.verificationCodes ? data.verificationCodes[email.toLowerCase().trim()] : void 0;
  },
  setVerificationCode: async (email, code, expires) => {
    const data = loadDatabase();
    if (!data.verificationCodes) data.verificationCodes = {};
    data.verificationCodes[email.toLowerCase().trim()] = { code, expires };
    await saveDatabase();
  },
  deleteVerificationCode: async (email) => {
    const data = loadDatabase();
    if (data.verificationCodes) {
      delete data.verificationCodes[email.toLowerCase().trim()];
      await saveDatabase();
    }
  },
  getResetOTP: (email) => {
    const data = loadDatabase();
    return data.resetOTPs ? data.resetOTPs[email.toLowerCase().trim()] : void 0;
  },
  setResetOTP: async (email, code, expires) => {
    const data = loadDatabase();
    if (!data.resetOTPs) data.resetOTPs = {};
    data.resetOTPs[email.toLowerCase().trim()] = { code, expires };
    await saveDatabase();
  },
  deleteResetOTP: async (email) => {
    const data = loadDatabase();
    if (data.resetOTPs) {
      delete data.resetOTPs[email.toLowerCase().trim()];
      await saveDatabase();
    }
  },
  resetDatabase: () => {
    dbCache = generateSeeds();
    saveDatabase();
  }
};

// server/routes/auth.ts
var import_express = require("express");
var import_bcryptjs2 = __toESM(require("bcryptjs"), 1);
var import_jsonwebtoken = __toESM(require("jsonwebtoken"), 1);
var import_nodemailer = __toESM(require("nodemailer"), 1);
var authRouter = (0, import_express.Router)();
var JWT_SECRET = process.env.JWT_SECRET || "facebook_clone_super_secret_session_key";
function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const tokenInHeader = authHeader && authHeader.split(" ")[1];
  let token = tokenInHeader;
  if (!token && req.headers.cookie) {
    const cookies = req.headers.cookie.split(";").reduce((acc, c) => {
      const [name, val] = c.trim().split("=");
      acc[name] = val;
      return acc;
    }, {});
    token = cookies["token"];
  }
  if (!token) {
    return res.status(401).json({ error: "Authentication token is missing" });
  }
  try {
    const decoded = import_jsonwebtoken.default.verify(token, JWT_SECRET);
    const user = db.getUserById(decoded.userId);
    if (!user) {
      return res.status(403).json({ error: "User no longer exists" });
    }
    if (user.isLocked) {
      return res.status(403).json({ error: "Account is locked. Please reset your password." });
    }
    if (user.isDeactivated) {
      return res.status(403).json({ error: "Account is deactivated" });
    }
    user.lastActiveAt = (/* @__PURE__ */ new Date()).toISOString();
    db.saveUser(user);
    req.user = user;
    next();
  } catch (err) {
    return res.status(403).json({ error: "Invalid or expired session token" });
  }
}
async function sendVerificationEmail(toEmail, code) {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || `"Social Space" <${user || "no-reply@socialspace.com"}>`;
  if (!user || !pass) {
    console.log(`\u26A0\uFE0F SMTP environment variables not configured. Verification code logged to console.`);
    return { success: true, realSent: false, error: "SMTP credentials missing. Using local simulation." };
  }
  try {
    const transporter = import_nodemailer.default.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user,
        pass
      }
    });
    const mailOptions = {
      from,
      to: toEmail,
      subject: "Email Verification Code - Social Space",
      text: `Your verification code is: ${code}

This code will expire in 10 minutes.

If you did not request this, please ignore this email.`,
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 500px; margin: 0 auto; padding: 25px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff;">
          <div style="text-align: center; margin-bottom: 20px;">
            <span style="font-size: 24px; font-weight: bold; color: #1877f2; letter-spacing: -0.5px;">Social Space</span>
          </div>
          <h2 style="font-size: 18px; font-weight: bold; color: #111827; margin-bottom: 10px; text-align: center;">Verify Your Email Address</h2>
          <p style="font-size: 13px; color: #4b5563; line-height: 1.5; margin-bottom: 20px; text-align: center;">
            Thank you for starting your registration! Use the verification code below to verify your email address and activate your profile:
          </p>
          <div style="text-align: center; margin: 25px 0;">
            <span style="display: inline-block; background-color: #f3f4f6; border: 1px solid #e5e7eb; padding: 12px 30px; font-size: 24px; font-family: monospace; font-weight: bold; letter-spacing: 6px; color: #1877f2; border-radius: 8px;">${code}</span>
          </div>
          <p style="font-size: 11px; color: #9ca3af; line-height: 1.5; text-align: center; margin-top: 25px; border-top: 1px solid #f3f4f6; padding-top: 15px;">
            This code will expire in 10 minutes. If you did not make this request, you can safely ignore this email.
          </p>
        </div>
      `
    };
    await transporter.sendMail(mailOptions);
    console.log(`\u2709\uFE0F Email successfully sent to ${toEmail}`);
    return { success: true, realSent: true };
  } catch (err) {
    console.error("\u274C Error sending verification email:", err);
    return { success: false, error: err.message, realSent: false };
  }
}
authRouter.post("/send-code", async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: "Email is required" });
  }
  const lowerEmail = email.toLowerCase().trim();
  if (!lowerEmail.includes("@")) {
    return res.status(400).json({ error: "Invalid email address" });
  }
  const existing = db.getUserByEmail(lowerEmail);
  if (existing) {
    return res.status(400).json({ error: "An account with this email already exists" });
  }
  const code = Math.floor(1e5 + Math.random() * 9e5).toString();
  await db.setVerificationCode(lowerEmail, code, Date.now() + 10 * 60 * 1e3);
  console.log(`
==================================================`);
  console.log(`\u2709\uFE0F [EMAIL VERIFICATION CODE FOR ${lowerEmail}]: ${code}`);
  console.log(`==================================================
`);
  const sendResult = await sendVerificationEmail(lowerEmail, code);
  return res.json({
    success: true,
    message: sendResult.realSent ? "Verification code has been sent to your email address!" : "Verification code generated locally.",
    realSent: sendResult.realSent,
    error: sendResult.error,
    code
    // Always return code for smooth simulation fallback
  });
});
authRouter.post("/register", async (req, res) => {
  const { username, email, password, gender, birthday, code } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: "Username, email, and password are required" });
  }
  if (!code) {
    return res.status(400).json({ error: "Email verification code is required. Please verify your email first." });
  }
  const lowerEmail = email.toLowerCase().trim();
  const existing = db.getUserByEmail(lowerEmail);
  if (existing) {
    return res.status(400).json({ error: "An account with this email already exists" });
  }
  const saved = db.getVerificationCode(lowerEmail);
  if (!saved) {
    return res.status(400).json({ error: "No verification session found. Please request a new code." });
  }
  if (Date.now() > saved.expires) {
    await db.deleteVerificationCode(lowerEmail);
    return res.status(400).json({ error: "Verification code has expired. Please request a new code." });
  }
  if (saved.code !== code.trim()) {
    return res.status(400).json({ error: "Incorrect verification code. Please check and try again." });
  }
  await db.deleteVerificationCode(lowerEmail);
  const salt = import_bcryptjs2.default.genSaltSync(10);
  const passwordHash = import_bcryptjs2.default.hashSync(password, salt);
  const newUser = {
    id: "usr-" + Math.random().toString(36).substr(2, 9),
    username,
    email: lowerEmail,
    passwordHash,
    profilePic: `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(username)}`,
    coverPhoto: "https://images.unsplash.com/photo-1557683316-973673baf926?w=800",
    bio: "Hello world, I just joined the network!",
    relationship: "Single",
    gender: gender || "Prefer not to say",
    birthday: birthday || "",
    friendsCount: 0,
    friends: [],
    followers: [],
    following: [],
    postsCount: 0,
    visibility: "Public",
    verifyBadge: false,
    loginHistory: [],
    failedLoginAttempts: 0,
    isLocked: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  db.saveUser(newUser);
  const token = import_jsonwebtoken.default.sign({ userId: newUser.id, email: newUser.email }, JWT_SECRET, { expiresIn: "7d" });
  newUser.loginHistory.push({
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    device: req.headers["user-agent"] || "Unknown Device",
    ip: req.ip || "127.0.0.1",
    status: "success"
  });
  db.saveUser(newUser);
  db.saveNotification({
    id: "ntf-" + Math.random().toString(36).substr(2, 9),
    recipientId: newUser.id,
    senderId: "usr-admin",
    senderName: "System Admin",
    senderAvatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
    type: "system",
    message: "Welcome to our social network! Complete your profile to connect with friends.",
    isRead: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  res.cookie("token", token, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1e3 });
  const { passwordHash: _, ...userWithoutPassword } = newUser;
  return res.status(201).json({ user: userWithoutPassword, token });
});
authRouter.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }
  const user = db.getUserByEmail(email);
  if (!user) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  if (user.isLocked) {
    return res.status(403).json({ error: "Your account is locked due to multiple failed login attempts. Please reset your password." });
  }
  const isValid = import_bcryptjs2.default.compareSync(password, user.passwordHash);
  const device = req.headers["user-agent"] || "Unknown Device";
  const ip = req.ip || "127.0.0.1";
  if (!isValid) {
    user.failedLoginAttempts += 1;
    user.loginHistory.push({
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      device,
      ip,
      status: "failed"
    });
    if (user.failedLoginAttempts >= 5) {
      user.isLocked = true;
      db.saveUser(user);
      return res.status(403).json({ error: "Account has been locked due to 5 consecutive failed login attempts. Contact admin or reset password." });
    }
    db.saveUser(user);
    return res.status(401).json({ error: "Invalid email or password" });
  }
  if (user.isDeactivated) {
    user.isDeactivated = false;
  }
  user.failedLoginAttempts = 0;
  user.loginHistory.push({
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    device,
    ip,
    status: "success"
  });
  db.saveUser(user);
  const token = import_jsonwebtoken.default.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });
  res.cookie("token", token, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1e3 });
  const { passwordHash: _, ...userWithoutPassword } = user;
  return res.json({ user: userWithoutPassword, token });
});
authRouter.post("/logout", (req, res) => {
  res.clearCookie("token");
  return res.json({ success: true, message: "Logged out successfully" });
});
authRouter.get("/me", authenticateToken, (req, res) => {
  const { passwordHash: _, ...userWithoutPassword } = req.user;
  return res.json({ user: userWithoutPassword });
});
authRouter.post("/forgot-password", async (req, res) => {
  const { email } = req.body;
  if (!email || !email.includes("@")) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  const lowerEmail = email.toLowerCase().trim();
  const user = db.getUserByEmail(lowerEmail);
  if (!user) {
    return res.status(404).json({ error: "No user account found with this email address." });
  }
  const code = Math.floor(1e5 + Math.random() * 9e5).toString();
  const expires = Date.now() + 10 * 60 * 1e3;
  await db.setResetOTP(lowerEmail, code, expires);
  console.log(`
==================================================`);
  console.log(`\u{1F511} [PASSWORD RESET OTP FOR ${lowerEmail}]: ${code}`);
  console.log(`==================================================
`);
  const emailResult = await sendVerificationEmail(
    user.email,
    code
  );
  db.saveNotification({
    id: "ntf-" + Math.random().toString(36).substr(2, 9),
    recipientId: user.id,
    senderId: "usr-admin",
    senderName: "System Security",
    senderAvatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
    type: "system",
    message: `A password reset code was requested for your account: ${code}`,
    isRead: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return res.json({
    success: true,
    message: emailResult.realSent ? "Password reset code has been sent to your email." : "Password reset code generated.",
    otp: code,
    realSent: emailResult.realSent
  });
});
authRouter.post("/verify-reset-code", async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ error: "Email and verification code are required." });
  }
  const lowerEmail = email.toLowerCase().trim();
  const record = db.getResetOTP(lowerEmail);
  if (!record) {
    return res.status(400).json({ error: "No password reset request found for this email. Please request a new code." });
  }
  if (Date.now() > record.expires) {
    await db.deleteResetOTP(lowerEmail);
    return res.status(400).json({ error: "Verification code has expired. Please request a new code." });
  }
  if (record.code !== otp.trim()) {
    return res.status(400).json({ error: "Invalid verification code. Please check the code and try again." });
  }
  return res.json({ success: true, message: "Verification code verified successfully." });
});
authRouter.post("/reset-password", async (req, res) => {
  const { email, otp, newPassword } = req.body;
  if (!email || !otp || !newPassword) {
    return res.status(400).json({ error: "Email, verification code, and new password are required." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: "New password must be at least 6 characters long." });
  }
  const lowerEmail = email.toLowerCase().trim();
  const user = db.getUserByEmail(lowerEmail);
  if (!user) {
    return res.status(404).json({ error: "User account not found." });
  }
  const record = db.getResetOTP(lowerEmail);
  if (!record) {
    return res.status(400).json({ error: "No password reset request found. Please request a new code." });
  }
  if (Date.now() > record.expires) {
    await db.deleteResetOTP(lowerEmail);
    return res.status(400).json({ error: "Verification code has expired. Please request a new code." });
  }
  if (record.code !== otp.trim()) {
    return res.status(400).json({ error: "Invalid verification code. Please check the code and try again." });
  }
  const salt = import_bcryptjs2.default.genSaltSync(10);
  user.passwordHash = import_bcryptjs2.default.hashSync(newPassword, salt);
  user.isLocked = false;
  user.failedLoginAttempts = 0;
  await db.deleteResetOTP(lowerEmail);
  db.saveUser(user);
  db.saveNotification({
    id: "ntf-" + Math.random().toString(36).substr(2, 9),
    recipientId: user.id,
    senderId: "usr-admin",
    senderName: "System Security",
    senderAvatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
    type: "system",
    message: "Your account password was successfully updated.",
    isRead: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return res.json({ success: true, message: "Password reset successful. You can now log in with your new password." });
});
authRouter.put("/profile", authenticateToken, (req, res) => {
  const user = req.user;
  const {
    username,
    bio,
    work,
    education,
    city,
    hometown,
    relationship,
    website,
    phone,
    birthday,
    gender,
    profilePic,
    coverPhoto,
    isDeactivated,
    currentPassword,
    newPassword
  } = req.body;
  if (currentPassword && newPassword) {
    const isValid = import_bcryptjs2.default.compareSync(currentPassword, user.passwordHash);
    if (!isValid) {
      return res.status(400).json({ error: "Incorrect current password" });
    }
    const salt = import_bcryptjs2.default.genSaltSync(10);
    user.passwordHash = import_bcryptjs2.default.hashSync(newPassword, salt);
  }
  if (username) user.username = username;
  if (bio !== void 0) user.bio = bio;
  if (work !== void 0) user.work = work;
  if (education !== void 0) user.education = education;
  if (city !== void 0) user.city = city;
  if (hometown !== void 0) user.hometown = hometown;
  if (relationship !== void 0) user.relationship = relationship;
  if (website !== void 0) user.website = website;
  if (phone !== void 0) user.phone = phone;
  if (birthday !== void 0) user.birthday = birthday;
  if (gender !== void 0) user.gender = gender;
  if (profilePic !== void 0) user.profilePic = profilePic;
  if (coverPhoto !== void 0) user.coverPhoto = coverPhoto;
  if (isDeactivated !== void 0) {
    user.isDeactivated = isDeactivated;
  }
  db.saveUser(user);
  if (profilePic !== void 0 || username) {
    const newPic = user.profilePic;
    const newName = user.username;
    const posts = db.getPosts();
    posts.forEach((p) => {
      let postModified = false;
      if (p.userId === user.id) {
        if (newPic) p.userAvatar = newPic;
        if (newName) p.username = newName;
        postModified = true;
      }
      if (p.comments) {
        p.comments.forEach((c) => {
          if (c.userId === user.id) {
            if (newPic) c.userAvatar = newPic;
            if (newName) c.username = newName;
            postModified = true;
          }
          if (c.replies) {
            c.replies.forEach((r) => {
              if (r.userId === user.id) {
                if (newPic) r.userAvatar = newPic;
                if (newName) r.username = newName;
                postModified = true;
              }
            });
          }
        });
      }
      if (postModified) {
        db.savePost(p);
      }
    });
    const stories = db.getStories();
    stories.forEach((s) => {
      if (s.userId === user.id) {
        if (newPic) s.userAvatar = newPic;
        if (newName) s.username = newName;
        db.updateStory(s);
      }
    });
    const marketplace = db.getMarketplace();
    marketplace.forEach((m) => {
      if (m.sellerId === user.id) {
        if (newPic) m.sellerAvatar = newPic;
        if (newName) m.sellerName = newName;
        db.saveMarketplace(m);
      }
    });
  }
  const { passwordHash: _, ...userWithoutPassword } = user;
  return res.json({ success: true, user: userWithoutPassword });
});
var auth_default = authRouter;

// server/routes/api.ts
var import_express2 = require("express");
var apiRouter = (0, import_express2.Router)();
function checkBlocked(userId1, userId2) {
  if (!userId1 || !userId2) return false;
  const user1 = db.getUserById(userId1);
  const user2 = db.getUserById(userId2);
  if (!user1 || !user2) return false;
  const blockedBy1 = user1.blockedUsers || [];
  const blockedBy2 = user2.blockedUsers || [];
  return blockedBy1.includes(userId2) || blockedBy2.includes(userId1);
}
apiRouter.get("/posts", authenticateToken, (req, res) => {
  const user = req.user;
  const { filter, userId, pageId, groupId, q } = req.query;
  let posts = db.getPosts();
  posts = posts.filter((p) => {
    if (p.isDraft || p.scheduledTime) {
      return p.userId === user.id;
    }
    return true;
  });
  posts = posts.filter((p) => !checkBlocked(user.id, p.userId));
  if (userId) {
    posts = posts.filter((p) => p.userId === userId);
  } else if (pageId) {
    posts = posts.filter((p) => p.location === `Page:${pageId}`);
  } else if (groupId) {
    posts = posts.filter((p) => p.location === `Group:${groupId}`);
  }
  if (q) {
    const query = q.toLowerCase();
    posts = posts.filter((p) => p.text.toLowerCase().includes(query) || p.hashtags?.some((h) => h.toLowerCase().includes(query)));
  }
  posts.sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const enrichedPosts = posts.map((p) => {
    const author = db.getUserById(p.userId);
    const userAvatar = author?.profilePic || p.userAvatar;
    const username = author?.username || p.username;
    const verifyBadge = author?.verifyBadge ?? p.verifyBadge;
    const comments = (p.comments || []).map((c) => {
      const cAuthor = db.getUserById(c.userId);
      const cAvatar = cAuthor?.profilePic || c.userAvatar;
      const cName = cAuthor?.username || c.username;
      const replies = (c.replies || []).map((r) => {
        const rAuthor = db.getUserById(r.userId);
        return {
          ...r,
          userAvatar: rAuthor?.profilePic || r.userAvatar,
          username: rAuthor?.username || r.username
        };
      });
      return {
        ...c,
        userAvatar: cAvatar,
        username: cName,
        replies
      };
    });
    return {
      ...p,
      userAvatar,
      username,
      verifyBadge,
      comments
    };
  });
  return res.json({ posts: enrichedPosts });
});
apiRouter.post("/posts", authenticateToken, (req, res) => {
  const user = req.user;
  const { text, mediaUrls, mediaType, feeling, location, tags, privacy, scheduledTime, isDraft, pollOptions } = req.body;
  if (!text && (!mediaUrls || mediaUrls.length === 0)) {
    return res.status(400).json({ error: "Post must contain either text or media" });
  }
  const hashtags = text ? (text.match(/#\w+/g) || []).map((t) => t.slice(1)) : [];
  const newPost = {
    id: "pst-" + Math.random().toString(36).substr(2, 9),
    userId: user.id,
    username: user.username,
    userAvatar: user.profilePic,
    verifyBadge: user.verifyBadge,
    text,
    mediaUrls,
    mediaType,
    feeling,
    location,
    tags,
    privacy: privacy || "Public",
    scheduledTime,
    isDraft,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    reactions: {},
    comments: [],
    hashtags,
    pollOptions: pollOptions ? pollOptions.map((opt) => ({ text: opt, votes: [] })) : void 0
  };
  db.savePost(newPost);
  user.postsCount = (user.postsCount || 0) + 1;
  db.saveUser(user);
  if (tags && tags.length > 0) {
    const suggestions = db.getUsers();
    tags.forEach((tag) => {
      const taggedUser = suggestions.find((u) => u.username === tag);
      if (taggedUser && taggedUser.id !== user.id) {
        db.saveNotification({
          id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
          recipientId: taggedUser.id,
          senderId: user.id,
          senderName: user.username,
          senderAvatar: user.profilePic,
          type: "tag",
          message: "tagged you in a post",
          isRead: false,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          relatedId: newPost.id
        });
      }
    });
  }
  return res.status(201).json({ success: true, post: newPost });
});
apiRouter.put("/posts/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const post = db.getPostById(req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found" });
  if (post.userId !== user.id) return res.status(403).json({ error: "Unauthorized to edit this post" });
  const { text, mediaUrls, privacy, isPinned, commentsDisabled } = req.body;
  if (text !== void 0) post.text = text;
  if (mediaUrls !== void 0) post.mediaUrls = mediaUrls;
  if (privacy !== void 0) post.privacy = privacy;
  if (isPinned !== void 0) post.isPinned = isPinned;
  if (commentsDisabled !== void 0) post.commentsDisabled = commentsDisabled;
  db.savePost(post);
  return res.json({ success: true, post });
});
apiRouter.delete("/posts/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const post = db.getPostById(req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found" });
  if (post.userId !== user.id && user.id !== "usr-admin") {
    return res.status(403).json({ error: "Unauthorized to delete this post" });
  }
  db.deletePost(post.id);
  const postCreator = db.getUserById(post.userId);
  if (postCreator) {
    postCreator.postsCount = Math.max(0, (postCreator.postsCount || 1) - 1);
    db.saveUser(postCreator);
  }
  return res.json({ success: true, message: "Post deleted successfully" });
});
apiRouter.post("/posts/:id/react", authenticateToken, (req, res) => {
  const user = req.user;
  const post = db.getPostById(req.params.id);
  const { type } = req.body;
  if (!post) return res.status(404).json({ error: "Post not found" });
  if (post.reactions[user.id] === type) {
    delete post.reactions[user.id];
  } else {
    post.reactions[user.id] = type;
    if (post.userId !== user.id) {
      db.saveNotification({
        id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
        recipientId: post.userId,
        senderId: user.id,
        senderName: user.username,
        senderAvatar: user.profilePic,
        type: "like",
        message: `reacted ${type} to your post`,
        isRead: false,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        relatedId: post.id
      });
    }
  }
  db.savePost(post);
  return res.json({ success: true, reactions: post.reactions });
});
apiRouter.post("/posts/:id/comment", authenticateToken, (req, res) => {
  const user = req.user;
  const post = db.getPostById(req.params.id);
  const { text, parentCommentId } = req.body;
  if (!post) return res.status(404).json({ error: "Post not found" });
  if (post.commentsDisabled) return res.status(400).json({ error: "Comments are disabled on this post" });
  if (!text) return res.status(400).json({ error: "Comment text cannot be empty" });
  const id = "cmt-" + Math.random().toString(36).substr(2, 9);
  if (parentCommentId) {
    const parentComment = post.comments.find((c) => c.id === parentCommentId);
    if (!parentComment) return res.status(404).json({ error: "Parent comment not found" });
    const newReply = {
      id,
      userId: user.id,
      username: user.username,
      userAvatar: user.profilePic,
      text,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      reactions: {}
    };
    parentComment.replies.push(newReply);
    if (parentComment.userId !== user.id) {
      db.saveNotification({
        id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
        recipientId: parentComment.userId,
        senderId: user.id,
        senderName: user.username,
        senderAvatar: user.profilePic,
        type: "reply",
        message: "replied to your comment",
        isRead: false,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        relatedId: post.id
      });
    }
  } else {
    const newComment = {
      id,
      userId: user.id,
      username: user.username,
      userAvatar: user.profilePic,
      text,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      replies: [],
      reactions: {}
    };
    post.comments.push(newComment);
    if (post.userId !== user.id) {
      db.saveNotification({
        id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
        recipientId: post.userId,
        senderId: user.id,
        senderName: user.username,
        senderAvatar: user.profilePic,
        type: "comment",
        message: "commented on your post",
        isRead: false,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        relatedId: post.id
      });
    }
  }
  db.savePost(post);
  return res.status(210).json({ success: true, comments: post.comments });
});
apiRouter.post("/posts/:id/poll/vote", authenticateToken, (req, res) => {
  const user = req.user;
  const post = db.getPostById(req.params.id);
  const { optionIdx } = req.body;
  if (!post) return res.status(404).json({ error: "Post not found" });
  if (!post.pollOptions) return res.status(400).json({ error: "This post is not a poll" });
  post.pollOptions.forEach((opt) => {
    opt.votes = opt.votes.filter((id) => id !== user.id);
  });
  if (optionIdx >= 0 && optionIdx < post.pollOptions.length) {
    post.pollOptions[optionIdx].votes.push(user.id);
  }
  db.savePost(post);
  return res.json({ success: true, pollOptions: post.pollOptions });
});
apiRouter.get("/friends/suggestions", authenticateToken, (req, res) => {
  const user = req.user;
  const allUsers = db.getUsers();
  const suggestions = allUsers.filter((u) => {
    return u.id !== user.id && !(user.friends || []).includes(u.id) && !u.isDeactivated && !checkBlocked(user.id, u.id);
  });
  return res.json({ suggestions });
});
apiRouter.get("/friends/list", authenticateToken, (req, res) => {
  const user = req.user;
  const allUsers = db.getUsers();
  const friends = allUsers.filter((u) => (user.friends || []).includes(u.id) && !u.isDeactivated && !checkBlocked(user.id, u.id));
  return res.json({ friends });
});
apiRouter.get("/friends/requests", authenticateToken, (req, res) => {
  const user = req.user;
  const allNotifs = db.getNotifications();
  const received = allNotifs.filter((n) => n.recipientId === user.id && n.type === "friend_request");
  const sent = allNotifs.filter((n) => n.senderId === user.id && n.type === "friend_request");
  return res.json({ received, sent });
});
apiRouter.get("/users/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const targetUser = db.getUserById(req.params.id);
  if (!targetUser) return res.status(404).json({ error: "User not found" });
  const { passwordHash: _, ...userWithoutPassword } = targetUser;
  const isBlockedByMe = (user.blockedUsers || []).includes(targetUser.id);
  const hasBlockedMe = (targetUser.blockedUsers || []).includes(user.id);
  const isBlockedMutual = isBlockedByMe || hasBlockedMe;
  return res.json({
    user: userWithoutPassword,
    isBlockedByMe,
    hasBlockedMe,
    isBlockedMutual
  });
});
apiRouter.post("/friends/request/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);
  if (!target) return res.status(404).json({ error: "User not found" });
  if (checkBlocked(user.id, targetId)) {
    return res.status(403).json({ error: "You have blocked this user or been blocked by them" });
  }
  if (user.id === targetId) {
    return res.status(400).json({ error: "You cannot send a friend request to yourself" });
  }
  if ((user.friends || []).includes(targetId)) {
    return res.status(400).json({ error: "You are already friends with this user" });
  }
  const allNotifs = db.getNotifications();
  const existingReq = allNotifs.find(
    (n) => n.recipientId === targetId && n.senderId === user.id && n.type === "friend_request"
  );
  if (existingReq) {
    return res.status(400).json({ error: "Friend request already sent" });
  }
  const reverseReq = allNotifs.find(
    (n) => n.recipientId === user.id && n.senderId === targetId && n.type === "friend_request"
  );
  if (reverseReq) {
    if (!user.friends) user.friends = [];
    if (!target.friends) target.friends = [];
    if (!user.friends.includes(target.id)) user.friends.push(target.id);
    if (!target.friends.includes(user.id)) target.friends.push(user.id);
    user.friendsCount = user.friends.length;
    target.friendsCount = target.friends.length;
    db.deleteNotification(reverseReq.id);
    if (!user.following) user.following = [];
    if (!user.followers) user.followers = [];
    if (!target.following) target.following = [];
    if (!target.followers) target.followers = [];
    if (!user.following.includes(target.id)) user.following.push(target.id);
    if (!user.followers.includes(target.id)) user.followers.push(target.id);
    if (!target.following.includes(user.id)) target.following.push(user.id);
    if (!target.followers.includes(user.id)) target.followers.push(user.id);
    db.saveUser(user);
    db.saveUser(target);
    db.saveNotification({
      id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
      recipientId: target.id,
      senderId: user.id,
      senderName: user.username,
      senderAvatar: user.profilePic,
      type: "system",
      message: "accepted your friend request",
      isRead: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    return res.json({ success: true, isFriends: true, message: "Mutual friend request! You are now friends." });
  }
  db.saveNotification({
    id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
    recipientId: target.id,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: "friend_request",
    message: "sent you a friend request",
    isRead: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    relatedId: user.id
  });
  if (!user.following) user.following = [];
  if (!target.followers) target.followers = [];
  if (!user.following.includes(target.id)) user.following.push(target.id);
  if (!target.followers.includes(user.id)) target.followers.push(user.id);
  db.saveUser(user);
  db.saveUser(target);
  return res.json({ success: true, message: "Friend request sent successfully" });
});
apiRouter.post("/friends/cancel/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const targetId = req.params.id;
  const reqNotifs = db.getNotifications().filter(
    (n) => n.recipientId === targetId && n.senderId === user.id && n.type === "friend_request"
  );
  reqNotifs.forEach((n) => db.deleteNotification(n.id));
  return res.json({ success: true, message: "Friend request cancelled" });
});
apiRouter.post("/friends/accept/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const requesterId = req.params.id;
  const requester = db.getUserById(requesterId);
  if (!requester) return res.status(404).json({ error: "User not found" });
  if (checkBlocked(user.id, requesterId)) {
    return res.status(403).json({ error: "You have blocked this user or been blocked by them" });
  }
  if (!user.friends) user.friends = [];
  if (!requester.friends) requester.friends = [];
  if (!user.following) user.following = [];
  if (!user.followers) user.followers = [];
  if (!requester.following) requester.following = [];
  if (!requester.followers) requester.followers = [];
  if (!user.friends.includes(requester.id)) {
    user.friends.push(requester.id);
    user.friendsCount = user.friends.length;
  }
  if (!requester.friends.includes(user.id)) {
    requester.friends.push(user.id);
    requester.friendsCount = requester.friends.length;
  }
  if (!user.following.includes(requester.id)) user.following.push(requester.id);
  if (!user.followers.includes(requester.id)) user.followers.push(requester.id);
  if (!requester.following.includes(user.id)) requester.following.push(user.id);
  if (!requester.followers.includes(user.id)) requester.followers.push(user.id);
  db.saveUser(user);
  db.saveUser(requester);
  const notifications = db.getNotifications().filter(
    (n) => (n.recipientId === user.id && n.senderId === requesterId || n.recipientId === requesterId && n.senderId === user.id) && n.type === "friend_request"
  );
  notifications.forEach((n) => db.deleteNotification(n.id));
  db.saveNotification({
    id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
    recipientId: requester.id,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: "system",
    message: "accepted your friend request",
    isRead: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return res.json({ success: true, friends: user.friends });
});
apiRouter.post("/friends/reject/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const requesterId = req.params.id;
  const notifications = db.getNotifications().filter(
    (n) => (n.recipientId === user.id && n.senderId === requesterId || n.recipientId === requesterId && n.senderId === user.id) && n.type === "friend_request"
  );
  notifications.forEach((n) => db.deleteNotification(n.id));
  return res.json({ success: true, message: "Friend request declined" });
});
apiRouter.post("/friends/unfriend/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);
  if (target) {
    user.friends = (user.friends || []).filter((id) => id !== targetId);
    user.friendsCount = user.friends.length;
    target.friends = (target.friends || []).filter((id) => id !== user.id);
    target.friendsCount = target.friends.length;
    db.saveUser(user);
    db.saveUser(target);
  }
  const notifications = db.getNotifications().filter(
    (n) => (n.recipientId === user.id && n.senderId === targetId || n.recipientId === targetId && n.senderId === user.id) && n.type === "friend_request"
  );
  notifications.forEach((n) => db.deleteNotification(n.id));
  return res.json({ success: true, friends: user.friends });
});
apiRouter.post("/follow/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);
  if (!target) return res.status(404).json({ error: "User not found" });
  if (!user.following.includes(target.id)) {
    user.following.push(target.id);
  }
  if (!target.followers.includes(user.id)) {
    target.followers.push(user.id);
  }
  db.saveUser(user);
  db.saveUser(target);
  db.saveNotification({
    id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
    recipientId: target.id,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: "follow",
    message: "started following you",
    isRead: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    relatedId: user.id
  });
  return res.json({ success: true, following: user.following });
});
apiRouter.post("/unfollow/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);
  if (target) {
    user.following = user.following.filter((id) => id !== targetId);
    target.followers = target.followers.filter((id) => id !== user.id);
    db.saveUser(user);
    db.saveUser(target);
  }
  return res.json({ success: true, following: user.following });
});
apiRouter.post("/users/:id/block", authenticateToken, (req, res) => {
  const user = req.user;
  const targetId = req.params.id;
  if (user.id === targetId) {
    return res.status(400).json({ error: "You cannot block yourself" });
  }
  const target = db.getUserById(targetId);
  if (!target) return res.status(404).json({ error: "User not found" });
  if (!user.blockedUsers) user.blockedUsers = [];
  if (!target.blockedUsers) target.blockedUsers = [];
  if (!user.blockedUsers.includes(targetId)) {
    user.blockedUsers.push(targetId);
  }
  user.friends = (user.friends || []).filter((id) => id !== targetId);
  user.friendsCount = user.friends.length;
  target.friends = (target.friends || []).filter((id) => id !== user.id);
  target.friendsCount = target.friends.length;
  user.following = (user.following || []).filter((id) => id !== targetId);
  user.followers = (user.followers || []).filter((id) => id !== targetId);
  target.following = (target.following || []).filter((id) => id !== user.id);
  target.followers = (target.followers || []).filter((id) => id !== user.id);
  db.saveUser(user);
  db.saveUser(target);
  const data = db.getNotifications() || [];
  const toDelete = data.filter((n) => {
    const isFromUserToTarget = n.senderId === user.id && n.recipientId === targetId;
    const isFromTargetToUser = n.senderId === targetId && n.recipientId === user.id;
    return isFromUserToTarget || isFromTargetToUser;
  });
  toDelete.forEach((n) => db.deleteNotification(n.id));
  return res.json({ success: true, message: "User blocked successfully", blockedUsers: user.blockedUsers });
});
apiRouter.post("/users/:id/unblock", authenticateToken, (req, res) => {
  const user = req.user;
  const targetId = req.params.id;
  if (!user.blockedUsers) user.blockedUsers = [];
  if (user.blockedUsers.includes(targetId)) {
    user.blockedUsers = user.blockedUsers.filter((id) => id !== targetId);
    db.saveUser(user);
    return res.json({ success: true, message: "User unblocked successfully", blockedUsers: user.blockedUsers });
  }
  return res.status(400).json({ error: "User is not blocked" });
});
apiRouter.get("/users/blocked/list", authenticateToken, (req, res) => {
  const user = req.user;
  const allUsers = db.getUsers();
  const blockedList = allUsers.filter((u) => (user.blockedUsers || []).includes(u.id));
  const sanitizedList = blockedList.map((u) => {
    const { passwordHash, ...rest } = u;
    return rest;
  });
  return res.json({ blocked: sanitizedList });
});
apiRouter.get("/messages/contacts", authenticateToken, (req, res) => {
  const user = req.user;
  const allUsers = db.getUsers();
  const messages = db.getMessages();
  const chattedUserIds = /* @__PURE__ */ new Set();
  messages.forEach((m) => {
    if (m.senderId === user.id) chattedUserIds.add(m.receiverId);
    if (m.receiverId === user.id) chattedUserIds.add(m.senderId);
  });
  const getAugmentedUser = (u) => {
    const chatMsgs = messages.filter(
      (m) => m.senderId === user.id && m.receiverId === u.id || m.senderId === u.id && m.receiverId === user.id
    );
    let lastMessage = null;
    let unreadCount = 0;
    if (chatMsgs.length > 0) {
      const last = chatMsgs[chatMsgs.length - 1];
      unreadCount = chatMsgs.filter((m) => m.receiverId === user.id && !m.isRead).length;
      lastMessage = {
        id: last.id,
        text: last.text,
        senderId: last.senderId,
        receiverId: last.receiverId,
        createdAt: last.createdAt,
        isRead: last.isRead,
        mediaType: last.mediaType,
        gif: last.gif
      };
    }
    const notesPool = [
      "\u09A1\u09BF\u09AA\u09CD\u09B0\u09C7\u09B6\u09A8... \u{1F5A4}",
      "Sathiya \u2022 Im",
      "Busy coding \u{1F4BB}",
      "Sleeping... \u{1F634}",
      "At gym \u{1F4AA}",
      "Listening \u{1F3B5}",
      "Out pizza \u{1F355}",
      "DND \u{1F92B}",
      "Lucky \u2728",
      "Offline leaves \u{1F342}"
    ];
    const charCodeSum = u.username.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const hasNote = charCodeSum % 3 === 0;
    const statusNote = hasNote ? notesPool[charCodeSum % notesPool.length] : null;
    return {
      ...u,
      lastMessage,
      unreadCount,
      statusNote
    };
  };
  const contacts = allUsers.filter((u) => {
    if (u.id === user.id || u.isDeactivated || checkBlocked(user.id, u.id)) return false;
    const isFriend = (user.friends || []).includes(u.id);
    const hasMessaged = chattedUserIds.has(u.id);
    return isFriend || hasMessaged;
  }).map(getAugmentedUser);
  contacts.sort((a, b) => {
    const timeA = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
    const timeB = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
    if (timeA !== timeB) return timeB - timeA;
    return a.username.localeCompare(b.username);
  });
  const suggestions = allUsers.filter((u) => {
    if (u.id === user.id || u.isDeactivated || checkBlocked(user.id, u.id)) return false;
    const isFriend = (user.friends || []).includes(u.id);
    const hasMessaged = chattedUserIds.has(u.id);
    return !isFriend && !hasMessaged;
  }).map(getAugmentedUser);
  const all = allUsers.filter((u) => u.id !== user.id && !u.isDeactivated && !checkBlocked(user.id, u.id)).map(getAugmentedUser);
  return res.json({ contacts, suggestions, all });
});
apiRouter.get("/messages/unread/count", authenticateToken, (req, res) => {
  const user = req.user;
  const count = db.getMessages().filter((m) => m.receiverId === user.id && !m.isRead).length;
  return res.json({ count });
});
apiRouter.get("/messages/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const otherUserId = req.params.id;
  const messages = db.getMessages().filter((m) => {
    return m.senderId === user.id && m.receiverId === otherUserId || m.senderId === otherUserId && m.receiverId === user.id;
  });
  messages.forEach((m) => {
    if (m.receiverId === user.id && !m.isRead) {
      m.isRead = true;
      m.seenAt = (/* @__PURE__ */ new Date()).toISOString();
      db.updateMessage(m);
    }
  });
  const unreadMsgNotifs = db.getNotifications().filter(
    (n) => n.recipientId === user.id && n.senderId === otherUserId && n.type === "message" && !n.isRead
  );
  unreadMsgNotifs.forEach((n) => {
    n.isRead = true;
    db.saveNotification(n);
  });
  return res.json({ messages });
});
var typingMap = /* @__PURE__ */ new Map();
apiRouter.post("/messages/typing", authenticateToken, (req, res) => {
  const user = req.user;
  const { receiverId, isTyping } = req.body;
  if (!receiverId) return res.status(400).json({ error: "Receiver ID is required" });
  const key = `${user.id}_${receiverId}`;
  if (isTyping) {
    typingMap.set(key, Date.now());
  } else {
    typingMap.delete(key);
  }
  return res.json({ success: true });
});
apiRouter.get("/messages/typing/:targetUserId", authenticateToken, (req, res) => {
  const user = req.user;
  const targetUserId = req.params.targetUserId;
  const key = `${targetUserId}_${user.id}`;
  const timestamp = typingMap.get(key) || 0;
  const isTyping = Date.now() - timestamp < 3500;
  return res.json({ isTyping });
});
apiRouter.post("/messages", authenticateToken, (req, res) => {
  const user = req.user;
  const { receiverId, text, mediaUrl, mediaType, emoji, gif, senderId } = req.body;
  if (!receiverId) {
    res.status(400).json({ error: "Receiver ID is required" });
    return;
  }
  const finalSenderId = senderId || user.id;
  if (checkBlocked(finalSenderId, receiverId)) {
    res.status(403).json({ error: "You cannot message this user due to a block" });
    return;
  }
  const newMessage = {
    id: "msg-" + Math.random().toString(36).substr(2, 9),
    senderId: finalSenderId,
    receiverId,
    text: text || "",
    mediaUrl,
    mediaType,
    emoji,
    gif,
    isRead: false,
    isDelivered: true,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  db.saveMessage(newMessage);
  typingMap.delete(`${finalSenderId}_${receiverId}`);
  const existingUnreadNotifs = db.getNotifications().filter(
    (n) => n.recipientId === receiverId && n.senderId === user.id && n.type === "message" && !n.isRead
  );
  existingUnreadNotifs.forEach((n) => db.deleteNotification(n.id));
  db.saveNotification({
    id: "ntf-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
    recipientId: receiverId,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: "message",
    message: `sent you a message: "${text ? text.slice(0, 30) : "media attachment"}"`,
    isRead: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    relatedId: user.id
  });
  res.status(201).json({ success: true, message: newMessage });
  return;
});
apiRouter.delete("/messages/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const messages = db.getMessages();
  const msg = messages.find((m) => m.id === req.params.id);
  if (!msg) {
    res.status(404).json({ error: "Message not found" });
    return;
  }
  if (msg.senderId !== user.id) {
    res.status(403).json({ error: "Unauthorized to delete this message" });
    return;
  }
  msg.text = "This message was unsent";
  msg.mediaUrl = void 0;
  msg.gif = void 0;
  msg.emoji = void 0;
  db.updateMessage(msg);
  res.json({ success: true, message: msg });
  return;
});
apiRouter.get("/stories", authenticateToken, (req, res) => {
  const user = req.user;
  const stories = db.getStories();
  const activeStories = stories.filter((s) => {
    const ageMs = Date.now() - new Date(s.createdAt).getTime();
    return ageMs < 24 * 60 * 60 * 1e3 && !checkBlocked(user.id, s.userId);
  });
  const sanitizedStories = activeStories.map((s) => {
    if (s.userId !== user.id) {
      const { seenDetails, ...rest } = s;
      return rest;
    }
    return s;
  });
  res.json({ stories: sanitizedStories });
  return;
});
apiRouter.post("/stories", authenticateToken, (req, res) => {
  const user = req.user;
  const { mediaUrl, type } = req.body;
  if (!mediaUrl) {
    res.status(400).json({ error: "Media URL is required for stories" });
    return;
  }
  const newStory = {
    id: "str-" + Date.now().toString(36) + "-" + Math.random().toString(36).substr(2, 9),
    userId: user.id,
    username: user.username,
    userAvatar: user.profilePic,
    mediaUrl,
    type: type || "image",
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    seenBy: []
  };
  db.saveStory(newStory);
  res.status(201).json({ success: true, story: newStory });
  return;
});
apiRouter.post("/stories/:id/view", authenticateToken, (req, res) => {
  const user = req.user;
  const stories = db.getStories();
  const story = stories.find((s) => s.id === req.params.id);
  if (!story) {
    res.status(404).json({ error: "Story not found" });
    return;
  }
  if (checkBlocked(user.id, story.userId)) {
    res.status(403).json({ error: "You cannot view stories of blocked users" });
    return;
  }
  let updated = false;
  if (!story.seenBy.includes(user.id)) {
    story.seenBy.push(user.id);
    updated = true;
  }
  if (!story.seenDetails) {
    story.seenDetails = [];
  }
  const alreadySeen = story.seenDetails.some((d) => d.userId === user.id);
  if (!alreadySeen) {
    story.seenDetails.push({
      userId: user.id,
      username: user.username,
      userAvatar: user.profilePic || "",
      seenAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    updated = true;
  }
  if (updated) {
    db.updateStory(story);
  }
  res.json({
    success: true,
    seenBy: story.seenBy,
    seenDetails: story.userId === user.id ? story.seenDetails : void 0
  });
  return;
});
apiRouter.get("/marketplace", authenticateToken, (req, res) => {
  const { category, q, location } = req.query;
  let items = db.getMarketplace();
  if (category) {
    items = items.filter((i) => i.category.toLowerCase() === category.toLowerCase());
  }
  if (q) {
    const query = q.toLowerCase();
    items = items.filter((i) => i.title.toLowerCase().includes(query) || i.description.toLowerCase().includes(query));
  }
  if (location) {
    const loc = location.toLowerCase();
    items = items.filter((i) => i.location.toLowerCase().includes(loc));
  }
  return res.json({ items });
});
apiRouter.post("/marketplace", authenticateToken, (req, res) => {
  const user = req.user;
  const { title, description, price, category, mediaUrls, location } = req.body;
  if (!title || !price || !category || !mediaUrls || mediaUrls.length === 0) {
    return res.status(400).json({ error: "Title, price, category, and at least one image are required" });
  }
  const newItem = {
    id: "mkt-" + Math.random().toString(36).substr(2, 9),
    title,
    description: description || "",
    price: Number(price),
    category,
    mediaUrls,
    sellerId: user.id,
    sellerName: user.username,
    sellerAvatar: user.profilePic,
    location: location || "Unknown Location",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  db.saveMarketplace(newItem);
  return res.status(201).json({ success: true, item: newItem });
});
apiRouter.delete("/marketplace/:id", authenticateToken, (req, res) => {
  const user = req.user;
  const items = db.getMarketplace();
  const item = items.find((i) => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found" });
  if (item.sellerId !== user.id && user.id !== "usr-admin") {
    return res.status(403).json({ error: "Unauthorized to delete this product listing" });
  }
  db.deleteMarketplace(item.id);
  return res.json({ success: true, message: "Item listing deleted" });
});
apiRouter.get("/pages", authenticateToken, (req, res) => {
  return res.json({ pages: db.getPages() });
});
apiRouter.post("/pages", authenticateToken, (req, res) => {
  const user = req.user;
  const { name, category, bio, coverPhoto, profilePic } = req.body;
  if (!name || !category) return res.status(400).json({ error: "Page name and category are required" });
  const newPage = {
    id: "pg-" + Math.random().toString(36).substr(2, 9),
    name,
    category,
    bio: bio || "",
    coverPhoto: coverPhoto || "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800",
    profilePic: profilePic || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(name)}`,
    creatorId: user.id,
    followersCount: 1,
    followers: [user.id],
    posts: [],
    invitees: [],
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  db.savePage(newPage);
  return res.status(201).json({ success: true, page: newPage });
});
apiRouter.post("/pages/:id/follow", authenticateToken, (req, res) => {
  const user = req.user;
  const page = db.getPages().find((p) => p.id === req.params.id);
  if (!page) return res.status(404).json({ error: "Page not found" });
  if (page.followers.includes(user.id)) {
    page.followers = page.followers.filter((id) => id !== user.id);
  } else {
    page.followers.push(user.id);
  }
  page.followersCount = page.followers.length;
  db.savePage(page);
  return res.json({ success: true, followers: page.followers });
});
apiRouter.get("/groups", authenticateToken, (req, res) => {
  return res.json({ groups: db.getGroups() });
});
apiRouter.post("/groups", authenticateToken, (req, res) => {
  const user = req.user;
  const { name, description, privacy, coverPhoto } = req.body;
  if (!name) return res.status(400).json({ error: "Group name is required" });
  const newGroup = {
    id: "grp-" + Math.random().toString(36).substr(2, 9),
    name,
    description: description || "",
    privacy: privacy || "public",
    coverPhoto: coverPhoto || "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800",
    creatorId: user.id,
    members: [user.id],
    admins: [user.id],
    moderators: [],
    posts: [],
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  db.saveGroup(newGroup);
  return res.status(201).json({ success: true, group: newGroup });
});
apiRouter.post("/groups/:id/join", authenticateToken, (req, res) => {
  const user = req.user;
  const group = db.getGroups().find((g) => g.id === req.params.id);
  if (!group) return res.status(404).json({ error: "Group not found" });
  if (group.members.includes(user.id)) {
    group.members = group.members.filter((id) => id !== user.id);
    group.admins = group.admins.filter((id) => id !== user.id);
    group.moderators = group.moderators.filter((id) => id !== user.id);
  } else {
    group.members.push(user.id);
  }
  db.saveGroup(group);
  return res.json({ success: true, members: group.members });
});
apiRouter.get("/events", authenticateToken, (req, res) => {
  return res.json({ events: db.getEvents() });
});
apiRouter.post("/events", authenticateToken, (req, res) => {
  const user = req.user;
  const { title, description, date, location } = req.body;
  if (!title || !date || !location) return res.status(400).json({ error: "Title, date, and location are required" });
  const newEvent = {
    id: "evt-" + Math.random().toString(36).substr(2, 9),
    title,
    description: description || "",
    date,
    location,
    creatorId: user.id,
    creatorName: user.username,
    interested: [],
    attending: [user.id],
    invitees: [],
    calendarReminder: true,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  db.saveEvent(newEvent);
  return res.status(201).json({ success: true, event: newEvent });
});
apiRouter.post("/events/:id/respond", authenticateToken, (req, res) => {
  const user = req.user;
  const event = db.getEvents().find((e) => e.id === req.params.id);
  const { status } = req.body;
  if (!event) return res.status(404).json({ error: "Event not found" });
  event.attending = event.attending.filter((id) => id !== user.id);
  event.interested = event.interested.filter((id) => id !== user.id);
  if (status === "attending") {
    event.attending.push(user.id);
  } else if (status === "interested") {
    event.interested.push(user.id);
  }
  db.saveEvent(event);
  return res.json({ success: true, attending: event.attending, interested: event.interested });
});
apiRouter.get("/notifications", authenticateToken, (req, res) => {
  const user = req.user;
  const notifications = db.getNotifications().filter((n) => n.recipientId === user.id);
  return res.json({ notifications });
});
apiRouter.post("/notifications/read", authenticateToken, (req, res) => {
  const user = req.user;
  const notifications = db.getNotifications().filter((n) => n.recipientId === user.id);
  notifications.forEach((n) => {
    n.isRead = true;
    db.updateNotification(n);
  });
  return res.json({ success: true });
});
apiRouter.post("/notifications/clear", authenticateToken, (req, res) => {
  const user = req.user;
  db.clearAllNotifications(user.id);
  return res.json({ success: true });
});
apiRouter.post("/reports", authenticateToken, (req, res) => {
  const user = req.user;
  const { reportedId, type, reason } = req.body;
  if (!reportedId || !type || !reason) return res.status(400).json({ error: "Reported element ID, type, and reason are required" });
  const newReport = {
    id: "rep-" + Math.random().toString(36).substr(2, 9),
    reporterId: user.id,
    reportedId,
    type,
    reason,
    status: "pending",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  db.saveReport(newReport);
  return res.status(201).json({ success: true, report: newReport });
});
apiRouter.get("/admin/metrics", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") {
    return res.status(403).json({ error: "Unauthorized to view administrator dashboard" });
  }
  const users = db.getUsers();
  const posts = db.getPosts();
  const reports = db.getReports();
  const settings = db.getSettings();
  const totalUsers = users.length;
  const totalPosts = posts.length;
  const activeReports = reports.filter((r) => r.status === "pending").length;
  return res.json({
    metrics: {
      totalUsers,
      totalPosts,
      activeReports,
      totalMarketplace: db.getMarketplace().length,
      totalGroups: db.getGroups().length,
      totalPages: db.getPages().length
    },
    users: users.map(({ passwordHash: _, ...rest }) => rest),
    reports,
    settings
  });
});
apiRouter.get("/admin/users", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const users = db.getUsers().map(({ passwordHash: _, ...rest }) => rest);
  return res.json({ users });
});
apiRouter.get("/admin/reports", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const reports = db.getReports().filter((r) => r.status === "pending");
  const posts = db.getPosts();
  const users = db.getUsers();
  const groups = {};
  reports.forEach((r) => {
    if (!groups[r.reportedId]) {
      groups[r.reportedId] = [];
    }
    groups[r.reportedId].push(r);
  });
  const reportedPostsList = Object.keys(groups).map((postId) => {
    const postReports = groups[postId];
    const post = posts.find((p) => p.id === postId);
    const author = post ? users.find((u) => u.id === post.userId) : null;
    const reportedBy = postReports.map((r) => {
      const repUser = users.find((u) => u.id === r.reporterId);
      return repUser ? repUser.username : "Anonymous";
    });
    return {
      id: postId,
      authorName: author ? author.username : "System Generated",
      authorPic: author ? author.profilePic : "",
      text: post ? post.text : `Reported item with reason: ${postReports[0].reason}`,
      reportsCount: postReports.length,
      reportedBy
    };
  });
  return res.json({ reports: reportedPostsList });
});
apiRouter.post("/admin/users/:id/toggle-lock", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const targetUser = db.getUserById(req.params.id);
  if (!targetUser) return res.status(404).json({ error: "User not found" });
  targetUser.isLocked = !targetUser.isLocked;
  db.saveUser(targetUser);
  return res.json({ success: true, isLocked: targetUser.isLocked });
});
apiRouter.post("/admin/users/:id/toggle-verify", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const targetUser = db.getUserById(req.params.id);
  if (!targetUser) return res.status(404).json({ error: "User not found" });
  targetUser.verifyBadge = !targetUser.verifyBadge;
  db.saveUser(targetUser);
  return res.json({ success: true, verifyBadge: targetUser.verifyBadge });
});
apiRouter.delete("/admin/reports/:postId/dismiss", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const postId = req.params.postId;
  const reports = db.getReports();
  reports.forEach((r) => {
    if (r.reportedId === postId && r.status === "pending") {
      r.status = "dismissed";
      db.updateReport(r);
    }
  });
  return res.json({ success: true });
});
apiRouter.delete("/admin/reports/:postId/delete", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const postId = req.params.postId;
  db.deletePost(postId);
  const reports = db.getReports();
  reports.forEach((r) => {
    if (r.reportedId === postId && r.status === "pending") {
      r.status = "resolved";
      db.updateReport(r);
    }
  });
  return res.json({ success: true });
});
apiRouter.post("/admin/reports/:id/resolve", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const { status } = req.body;
  const reports = db.getReports();
  const report = reports.find((r) => r.id === req.params.id);
  if (!report) return res.status(404).json({ error: "Report not found" });
  report.status = status || "resolved";
  db.updateReport(report);
  return res.json({ success: true, report });
});
apiRouter.put("/admin/settings", authenticateToken, (req, res) => {
  const user = req.user;
  if (user.id !== "usr-admin") return res.status(403).json({ error: "Admin only action" });
  const { siteName, maintenanceMode, allowSignups, defaultTheme } = req.body;
  const settings = db.getSettings();
  if (siteName !== void 0) settings.siteName = siteName;
  if (maintenanceMode !== void 0) settings.maintenanceMode = maintenanceMode;
  if (allowSignups !== void 0) settings.allowSignups = allowSignups;
  if (defaultTheme !== void 0) settings.defaultTheme = defaultTheme;
  db.saveSettings(settings);
  return res.json({ success: true, settings });
});
var api_default = apiRouter;

// server/api-entry.ts
var import_serverless_http = __toESM(require("serverless-http"), 1);
var app = (0, import_express3.default)();
app.use((0, import_cors.default)({
  origin: true,
  credentials: true
}));
app.use(import_express3.default.json({ limit: "50mb" }));
app.use(import_express3.default.urlencoded({ extended: true, limit: "50mb" }));
var dbInitPromise = null;
app.use(async (_req, _res, next) => {
  try {
    if (!dbInitPromise) {
      dbInitPromise = initMongoDB();
    }
    await dbInitPromise;
  } catch (e) {
    console.error("Serverless DB initialization notice:", e);
  }
  next();
});
app.use("/.netlify/functions/api/auth", auth_default);
app.use("/api/auth", auth_default);
app.use("/auth", auth_default);
app.use("/.netlify/functions/api", api_default);
app.use("/api", api_default);
app.use("/", api_default);
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: (/* @__PURE__ */ new Date()).toISOString() });
});
app.get("/health", (_req, res) => {
  res.json({ status: "ok", time: (/* @__PURE__ */ new Date()).toISOString() });
});
var handler = (0, import_serverless_http.default)(app);
var api_entry_default = app;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  handler
});
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
