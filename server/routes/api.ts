/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Router, Request, Response } from 'express';
import { db } from '../db';
import { authenticateToken } from './auth';
import { Post, Comment, Reply, Message, Notification, Page, Group, Story, MarketplaceItem, Event, Report, ReactionType } from '../../src/types';

const apiRouter = Router();

// Helper to check if there is a block relationship between two users
function checkBlocked(userId1: string, userId2: string): boolean {
  if (!userId1 || !userId2) return false;
  const user1 = db.getUserById(userId1);
  const user2 = db.getUserById(userId2);
  if (!user1 || !user2) return false;
  
  const blockedBy1 = user1.blockedUsers || [];
  const blockedBy2 = user2.blockedUsers || [];
  
  return blockedBy1.includes(userId2) || blockedBy2.includes(userId1);
}

// ==========================================
// 1. POSTS / FEED ENDPOINTS
// ==========================================

// Get feed posts (supports sorting, page filtering, group filtering)
apiRouter.get('/posts', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { filter, userId, pageId, groupId, q } = req.query;

  let posts = db.getPosts();

  // Exclude scheduled and drafts unless they belong to the current user
  posts = posts.filter(p => {
    if (p.isDraft || p.scheduledTime) {
      return p.userId === user.id;
    }
    return true;
  });

  // Exclude posts from blocked users or who blocked us
  posts = posts.filter(p => !checkBlocked(user.id, p.userId));

  // Filter based on queries
  if (userId) {
    posts = posts.filter(p => p.userId === userId);
  } else if (pageId) {
    // If we support pages, posts can have pageId or we can structure page posts
    posts = posts.filter(p => p.location === `Page:${pageId}`);
  } else if (groupId) {
    posts = posts.filter(p => p.location === `Group:${groupId}`);
  }

  // Text search
  if (q) {
    const query = (q as string).toLowerCase();
    posts = posts.filter(p => p.text.toLowerCase().includes(query) || p.hashtags?.some(h => h.toLowerCase().includes(query)));
  }

  // Sort: Pinned posts first, then newest
  posts.sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  // Enrich posts with the author's latest profile picture, username, and verify badge from users table
  const enrichedPosts = posts.map(p => {
    const author = db.getUserById(p.userId);
    const userAvatar = author?.profilePic || p.userAvatar;
    const username = author?.username || p.username;
    const verifyBadge = author?.verifyBadge ?? p.verifyBadge;

    const comments = (p.comments || []).map(c => {
      const cAuthor = db.getUserById(c.userId);
      const cAvatar = cAuthor?.profilePic || c.userAvatar;
      const cName = cAuthor?.username || c.username;

      const replies = (c.replies || []).map(r => {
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

// Create Post
apiRouter.post('/posts', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { text, mediaUrls, mediaType, feeling, location, tags, privacy, scheduledTime, isDraft, pollOptions } = req.body;

  if (!text && (!mediaUrls || mediaUrls.length === 0)) {
    return res.status(400).json({ error: 'Post must contain either text or media' });
  }

  // Parse hashtags
  const hashtags = text ? (text.match(/#\w+/g) || []).map((t: string) => t.slice(1)) : [];

  const newPost: Post = {
    id: 'pst-' + Math.random().toString(36).substr(2, 9),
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
    privacy: privacy || 'Public',
    scheduledTime,
    isDraft,
    createdAt: new Date().toISOString(),
    reactions: {},
    comments: [],
    hashtags,
    pollOptions: pollOptions ? pollOptions.map((opt: string) => ({ text: opt, votes: [] })) : undefined
  };

  db.savePost(newPost);

  // Update user post count
  user.postsCount = (user.postsCount || 0) + 1;
  db.saveUser(user);

  // Notify tagged friends
  if (tags && tags.length > 0) {
    const suggestions = db.getUsers();
    tags.forEach((tag: string) => {
      const taggedUser = suggestions.find(u => u.username === tag);
      if (taggedUser && taggedUser.id !== user.id) {
        db.saveNotification({
          id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
          recipientId: taggedUser.id,
          senderId: user.id,
          senderName: user.username,
          senderAvatar: user.profilePic,
          type: 'tag',
          message: 'tagged you in a post',
          isRead: false,
          createdAt: new Date().toISOString(),
          relatedId: newPost.id
        });
      }
    });
  }

  return res.status(201).json({ success: true, post: newPost });
});

// Edit Post
apiRouter.put('/posts/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const post = db.getPostById(req.params.id);

  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.userId !== user.id) return res.status(403).json({ error: 'Unauthorized to edit this post' });

  const { text, mediaUrls, privacy, isPinned, commentsDisabled } = req.body;
  if (text !== undefined) post.text = text;
  if (mediaUrls !== undefined) post.mediaUrls = mediaUrls;
  if (privacy !== undefined) post.privacy = privacy;
  if (isPinned !== undefined) post.isPinned = isPinned;
  if (commentsDisabled !== undefined) post.commentsDisabled = commentsDisabled;

  db.savePost(post);
  return res.json({ success: true, post });
});

// Delete Post
apiRouter.delete('/posts/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const post = db.getPostById(req.params.id);

  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.userId !== user.id && user.id !== 'usr-admin') {
    return res.status(403).json({ error: 'Unauthorized to delete this post' });
  }

  db.deletePost(post.id);

  // Decrement user post count
  const postCreator = db.getUserById(post.userId);
  if (postCreator) {
    postCreator.postsCount = Math.max(0, (postCreator.postsCount || 1) - 1);
    db.saveUser(postCreator);
  }

  return res.json({ success: true, message: 'Post deleted successfully' });
});

// React to Post
apiRouter.post('/posts/:id/react', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const post = db.getPostById(req.params.id);
  const { type } = req.body; // ReactionType (like, love, care, etc.)

  if (!post) return res.status(404).json({ error: 'Post not found' });

  if (post.reactions[user.id] === type) {
    // Untoggle
    delete post.reactions[user.id];
  } else {
    // Add or update reaction
    post.reactions[user.id] = type;

    // Send notification
    if (post.userId !== user.id) {
      db.saveNotification({
        id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
        recipientId: post.userId,
        senderId: user.id,
        senderName: user.username,
        senderAvatar: user.profilePic,
        type: 'like',
        message: `reacted ${type} to your post`,
        isRead: false,
        createdAt: new Date().toISOString(),
        relatedId: post.id
      });
    }
  }

  db.savePost(post);
  return res.json({ success: true, reactions: post.reactions });
});

// Create Comment or Reply
apiRouter.post('/posts/:id/comment', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const post = db.getPostById(req.params.id);
  const { text, parentCommentId } = req.body;

  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.commentsDisabled) return res.status(400).json({ error: 'Comments are disabled on this post' });
  if (!text) return res.status(400).json({ error: 'Comment text cannot be empty' });

  const id = 'cmt-' + Math.random().toString(36).substr(2, 9);

  if (parentCommentId) {
    // Nested Reply
    const parentComment = post.comments.find(c => c.id === parentCommentId);
    if (!parentComment) return res.status(404).json({ error: 'Parent comment not found' });

    const newReply: Reply = {
      id,
      userId: user.id,
      username: user.username,
      userAvatar: user.profilePic,
      text,
      createdAt: new Date().toISOString(),
      reactions: {}
    };

    parentComment.replies.push(newReply);

    // Notify parent comment creator
    if (parentComment.userId !== user.id) {
      db.saveNotification({
        id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
        recipientId: parentComment.userId,
        senderId: user.id,
        senderName: user.username,
        senderAvatar: user.profilePic,
        type: 'reply',
        message: 'replied to your comment',
        isRead: false,
        createdAt: new Date().toISOString(),
        relatedId: post.id
      });
    }
  } else {
    // Normal Comment
    const newComment: Comment = {
      id,
      userId: user.id,
      username: user.username,
      userAvatar: user.profilePic,
      text,
      createdAt: new Date().toISOString(),
      replies: [],
      reactions: {}
    };

    post.comments.push(newComment);

    // Notify post creator
    if (post.userId !== user.id) {
      db.saveNotification({
        id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
        recipientId: post.userId,
        senderId: user.id,
        senderName: user.username,
        senderAvatar: user.profilePic,
        type: 'comment',
        message: 'commented on your post',
        isRead: false,
        createdAt: new Date().toISOString(),
        relatedId: post.id
      });
    }
  }

  db.savePost(post);
  return res.status(210).json({ success: true, comments: post.comments });
});

// Vote on Poll
apiRouter.post('/posts/:id/poll/vote', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const post = db.getPostById(req.params.id);
  const { optionIdx } = req.body;

  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (!post.pollOptions) return res.status(400).json({ error: 'This post is not a poll' });

  // Remove existing vote by user in this poll
  post.pollOptions.forEach(opt => {
    opt.votes = opt.votes.filter(id => id !== user.id);
  });

  // Add new vote
  if (optionIdx >= 0 && optionIdx < post.pollOptions.length) {
    post.pollOptions[optionIdx].votes.push(user.id);
  }

  db.savePost(post);
  return res.json({ success: true, pollOptions: post.pollOptions });
});

// ==========================================
// 2. FRIENDS & FOLLOWERS SYSTEM
// ==========================================

// Get user list and suggestions
apiRouter.get('/friends/suggestions', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const allUsers = db.getUsers();

  // Exclude current user, actual friends, and blocked users
  const suggestions = allUsers.filter(u => {
    return u.id !== user.id && !(user.friends || []).includes(u.id) && !u.isDeactivated && !checkBlocked(user.id, u.id);
  });

  return res.json({ suggestions });
});

// Get user's actual friends
apiRouter.get('/friends/list', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const allUsers = db.getUsers();
  const friends = allUsers.filter(u => (user.friends || []).includes(u.id) && !u.isDeactivated && !checkBlocked(user.id, u.id));
  return res.json({ friends });
});

// Get pending friend requests received AND sent
apiRouter.get('/friends/requests', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const allNotifs = db.getNotifications();
  
  // Received friend requests
  const received = allNotifs.filter(n => n.recipientId === user.id && n.type === 'friend_request');
  // Sent friend requests
  const sent = allNotifs.filter(n => n.senderId === user.id && n.type === 'friend_request');

  return res.json({ received, sent });
});

// Get user profile details by ID
apiRouter.get('/users/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetUser = db.getUserById(req.params.id);
  if (!targetUser) return res.status(404).json({ error: 'User not found' });
  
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

// Send Friend Request / Follow
apiRouter.post('/friends/request/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);

  if (!target) return res.status(404).json({ error: 'User not found' });

  if (checkBlocked(user.id, targetId)) {
    return res.status(403).json({ error: 'You have blocked this user or been blocked by them' });
  }

  // Prevent sending request to self
  if (user.id === targetId) {
    return res.status(400).json({ error: 'You cannot send a friend request to yourself' });
  }

  // Already friends?
  if ((user.friends || []).includes(targetId)) {
    return res.status(400).json({ error: 'You are already friends with this user' });
  }

  const allNotifs = db.getNotifications();

  // Friend request already sent?
  const existingReq = allNotifs.find(
    n => n.recipientId === targetId && n.senderId === user.id && n.type === 'friend_request'
  );
  if (existingReq) {
    return res.status(400).json({ error: 'Friend request already sent' });
  }

  // Reverse request exists? (Target user already sent a request to current user) -> Auto Accept!
  const reverseReq = allNotifs.find(
    n => n.recipientId === user.id && n.senderId === targetId && n.type === 'friend_request'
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
      id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
      recipientId: target.id,
      senderId: user.id,
      senderName: user.username,
      senderAvatar: user.profilePic,
      type: 'system',
      message: 'accepted your friend request',
      isRead: false,
      createdAt: new Date().toISOString()
    });

    return res.json({ success: true, isFriends: true, message: 'Mutual friend request! You are now friends.' });
  }

  // Standard action: send a Friend Request system notification to the target user
  db.saveNotification({
    id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
    recipientId: target.id,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: 'friend_request',
    message: 'sent you a friend request',
    isRead: false,
    createdAt: new Date().toISOString(),
    relatedId: user.id
  });

  // Auto-follow target user
  if (!user.following) user.following = [];
  if (!target.followers) target.followers = [];
  if (!user.following.includes(target.id)) user.following.push(target.id);
  if (!target.followers.includes(user.id)) target.followers.push(user.id);

  db.saveUser(user);
  db.saveUser(target);

  return res.json({ success: true, message: 'Friend request sent successfully' });
});

// Cancel Friend Request
apiRouter.post('/friends/cancel/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetId = req.params.id;

  const reqNotifs = db.getNotifications().filter(
    n => n.recipientId === targetId && n.senderId === user.id && n.type === 'friend_request'
  );
  reqNotifs.forEach(n => db.deleteNotification(n.id));

  return res.json({ success: true, message: 'Friend request cancelled' });
});

// Accept Friend Request
apiRouter.post('/friends/accept/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const requesterId = req.params.id;
  const requester = db.getUserById(requesterId);

  if (!requester) return res.status(404).json({ error: 'User not found' });

  if (checkBlocked(user.id, requesterId)) {
    return res.status(403).json({ error: 'You have blocked this user or been blocked by them' });
  }

  // Ensure array properties exist
  if (!user.friends) user.friends = [];
  if (!requester.friends) requester.friends = [];
  if (!user.following) user.following = [];
  if (!user.followers) user.followers = [];
  if (!requester.following) requester.following = [];
  if (!requester.followers) requester.followers = [];

  // Add mutual friends
  if (!user.friends.includes(requester.id)) {
    user.friends.push(requester.id);
    user.friendsCount = user.friends.length;
  }
  if (!requester.friends.includes(user.id)) {
    requester.friends.push(user.id);
    requester.friendsCount = requester.friends.length;
  }

  // Auto mutual follow
  if (!user.following.includes(requester.id)) user.following.push(requester.id);
  if (!user.followers.includes(requester.id)) user.followers.push(requester.id);
  if (!requester.following.includes(user.id)) requester.following.push(user.id);
  if (!requester.followers.includes(user.id)) requester.followers.push(user.id);

  db.saveUser(user);
  db.saveUser(requester);

  // Clear previous request notification in either direction
  const notifications = db.getNotifications().filter(
    n => ((n.recipientId === user.id && n.senderId === requesterId) || (n.recipientId === requesterId && n.senderId === user.id)) && n.type === 'friend_request'
  );
  notifications.forEach(n => db.deleteNotification(n.id));

  db.saveNotification({
    id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
    recipientId: requester.id,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: 'system',
    message: 'accepted your friend request',
    isRead: false,
    createdAt: new Date().toISOString()
  });

  return res.json({ success: true, friends: user.friends });
});

// Reject Friend Request
apiRouter.post('/friends/reject/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const requesterId = req.params.id;

  // Clear previous request notification in either direction
  const notifications = db.getNotifications().filter(
    n => ((n.recipientId === user.id && n.senderId === requesterId) || (n.recipientId === requesterId && n.senderId === user.id)) && n.type === 'friend_request'
  );
  notifications.forEach(n => db.deleteNotification(n.id));

  return res.json({ success: true, message: 'Friend request declined' });
});

// Unfriend User
apiRouter.post('/friends/unfriend/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);

  if (target) {
    user.friends = (user.friends || []).filter(id => id !== targetId);
    user.friendsCount = user.friends.length;
    target.friends = (target.friends || []).filter(id => id !== user.id);
    target.friendsCount = target.friends.length;

    db.saveUser(user);
    db.saveUser(target);
  }

  // Clear any leftover friend request notifications
  const notifications = db.getNotifications().filter(
    n => ((n.recipientId === user.id && n.senderId === targetId) || (n.recipientId === targetId && n.senderId === user.id)) && n.type === 'friend_request'
  );
  notifications.forEach(n => db.deleteNotification(n.id));

  return res.json({ success: true, friends: user.friends });
});

// Follow User
apiRouter.post('/follow/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);

  if (!target) return res.status(404).json({ error: 'User not found' });

  if (!user.following.includes(target.id)) {
    user.following.push(target.id);
  }
  if (!target.followers.includes(user.id)) {
    target.followers.push(user.id);
  }

  db.saveUser(user);
  db.saveUser(target);

  // Notify target
  db.saveNotification({
    id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
    recipientId: target.id,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: 'follow',
    message: 'started following you',
    isRead: false,
    createdAt: new Date().toISOString(),
    relatedId: user.id
  });

  return res.json({ success: true, following: user.following });
});

// Unfollow User
apiRouter.post('/unfollow/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetId = req.params.id;
  const target = db.getUserById(targetId);

  if (target) {
    user.following = user.following.filter(id => id !== targetId);
    target.followers = target.followers.filter(id => id !== user.id);
    db.saveUser(user);
    db.saveUser(target);
  }

  return res.json({ success: true, following: user.following });
});

// Block User
apiRouter.post('/users/:id/block', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetId = req.params.id;

  if (user.id === targetId) {
    return res.status(400).json({ error: 'You cannot block yourself' });
  }

  const target = db.getUserById(targetId);
  if (!target) return res.status(404).json({ error: 'User not found' });

  // Initialize blockedUsers arrays if needed
  if (!user.blockedUsers) user.blockedUsers = [];
  if (!target.blockedUsers) target.blockedUsers = [];

  // Add targetId to user's blocked list
  if (!user.blockedUsers.includes(targetId)) {
    user.blockedUsers.push(targetId);
  }

  // Auto-unfriend
  user.friends = (user.friends || []).filter(id => id !== targetId);
  user.friendsCount = user.friends.length;
  target.friends = (target.friends || []).filter(id => id !== user.id);
  target.friendsCount = target.friends.length;

  // Auto-unfollow
  user.following = (user.following || []).filter(id => id !== targetId);
  user.followers = (user.followers || []).filter(id => id !== targetId);
  target.following = (target.following || []).filter(id => id !== user.id);
  target.followers = (target.followers || []).filter(id => id !== user.id);

  db.saveUser(user);
  db.saveUser(target);

  // Clear mutual notifications/friend requests/follow notifications
  const data = db.getNotifications() || [];
  const toDelete = data.filter(n => {
    const isFromUserToTarget = n.senderId === user.id && n.recipientId === targetId;
    const isFromTargetToUser = n.senderId === targetId && n.recipientId === user.id;
    return isFromUserToTarget || isFromTargetToUser;
  });
  toDelete.forEach(n => db.deleteNotification(n.id));

  return res.json({ success: true, message: 'User blocked successfully', blockedUsers: user.blockedUsers });
});

// Unblock User
apiRouter.post('/users/:id/unblock', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetId = req.params.id;

  if (!user.blockedUsers) user.blockedUsers = [];

  if (user.blockedUsers.includes(targetId)) {
    user.blockedUsers = user.blockedUsers.filter(id => id !== targetId);
    db.saveUser(user);
    return res.json({ success: true, message: 'User unblocked successfully', blockedUsers: user.blockedUsers });
  }

  return res.status(400).json({ error: 'User is not blocked' });
});

// Get Blocked Users List
apiRouter.get('/users/blocked/list', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const allUsers = db.getUsers();
  const blockedList = allUsers.filter(u => (user.blockedUsers || []).includes(u.id));
  
  const sanitizedList = blockedList.map(u => {
    const { passwordHash, ...rest } = u;
    return rest;
  });

  return res.json({ blocked: sanitizedList });
});

// ==========================================
// 3. MESSENGER CHAT
// ==========================================

// Get contacts for messenger (friends, users messaged, and other active users)
apiRouter.get('/messages/contacts', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const allUsers = db.getUsers();

  // Get IDs of users with whom the current user has chatted
  const messages = db.getMessages();
  const chattedUserIds = new Set<string>();
  messages.forEach(m => {
    if (m.senderId === user.id) chattedUserIds.add(m.receiverId);
    if (m.receiverId === user.id) chattedUserIds.add(m.senderId);
  });

  const getAugmentedUser = (u: any) => {
    // Find messages between current user and u
    const chatMsgs = messages.filter(m => 
      (m.senderId === user.id && m.receiverId === u.id) ||
      (m.senderId === u.id && m.receiverId === user.id)
    );
    let lastMessage = null;
    let unreadCount = 0;
    if (chatMsgs.length > 0) {
      const last = chatMsgs[chatMsgs.length - 1];
      unreadCount = chatMsgs.filter(m => m.receiverId === user.id && !m.isRead).length;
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
      "ডিপ্রেশন... 🖤",
      "Sathiya • Im",
      "Busy coding 💻",
      "Sleeping... 😴",
      "At gym 💪",
      "Listening 🎵",
      "Out pizza 🍕",
      "DND 🤫",
      "Lucky ✨",
      "Offline leaves 🍂"
    ];
    const charCodeSum = u.username.split('').reduce((acc: number, char: string) => acc + char.charCodeAt(0), 0);
    const hasNote = charCodeSum % 3 === 0;
    const statusNote = hasNote ? notesPool[charCodeSum % notesPool.length] : null;

    return {
      ...u,
      lastMessage,
      unreadCount,
      statusNote
    };
  };

  // Contacts: actual friends or people we have exchanged messages with
  const contacts = allUsers
    .filter(u => {
      if (u.id === user.id || u.isDeactivated || checkBlocked(user.id, u.id)) return false;
      const isFriend = (user.friends || []).includes(u.id);
      const hasMessaged = chattedUserIds.has(u.id);
      return isFriend || hasMessaged;
    })
    .map(getAugmentedUser);

  // Sort contacts by latest message timestamp descending so recent chats are always at top
  contacts.sort((a, b) => {
    const timeA = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
    const timeB = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
    if (timeA !== timeB) return timeB - timeA;
    return a.username.localeCompare(b.username);
  });

  // Suggestions: users who are not friends and we have not chatted with yet
  const suggestions = allUsers
    .filter(u => {
      if (u.id === user.id || u.isDeactivated || checkBlocked(user.id, u.id)) return false;
      const isFriend = (user.friends || []).includes(u.id);
      const hasMessaged = chattedUserIds.has(u.id);
      return !isFriend && !hasMessaged;
    })
    .map(getAugmentedUser);

  // All valid users (except current user) to allow starting any conversation
  const all = allUsers
    .filter(u => u.id !== user.id && !u.isDeactivated && !checkBlocked(user.id, u.id))
    .map(getAugmentedUser);

  return res.json({ contacts, suggestions, all });
});

// Get unread messages count for current user
apiRouter.get('/messages/unread/count', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const count = db.getMessages().filter(m => m.receiverId === user.id && !m.isRead).length;
  return res.json({ count });
});

// Get chat logs between users
apiRouter.get('/messages/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const otherUserId = req.params.id;

  const messages = db.getMessages().filter(m => {
    return (m.senderId === user.id && m.receiverId === otherUserId) ||
           (m.senderId === otherUserId && m.receiverId === user.id);
  });

  // Mark all incoming messages in this chat as read
  messages.forEach(m => {
    if (m.receiverId === user.id && !m.isRead) {
      m.isRead = true;
      m.seenAt = new Date().toISOString();
      db.updateMessage(m);
    }
  });

  // Mark all unread message notifications from this user as read
  const unreadMsgNotifs = db.getNotifications().filter(
    n => n.recipientId === user.id && n.senderId === otherUserId && n.type === 'message' && !n.isRead
  );
  unreadMsgNotifs.forEach(n => {
    n.isRead = true;
    db.saveNotification(n);
  });

  return res.json({ messages });
});

// Real-time Typing Status Map
const typingMap = new Map<string, number>();

apiRouter.post('/messages/typing', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { receiverId, isTyping } = req.body;
  if (!receiverId) return res.status(400).json({ error: 'Receiver ID is required' });

  const key = `${user.id}_${receiverId}`;
  if (isTyping) {
    typingMap.set(key, Date.now());
  } else {
    typingMap.delete(key);
  }
  return res.json({ success: true });
});

apiRouter.get('/messages/typing/:targetUserId', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const targetUserId = req.params.targetUserId;
  const key = `${targetUserId}_${user.id}`;
  const timestamp = typingMap.get(key) || 0;
  const isTyping = Date.now() - timestamp < 3500;
  return res.json({ isTyping });
});

// Send message
apiRouter.post('/messages', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { receiverId, text, mediaUrl, mediaType, emoji, gif, senderId } = req.body;

  if (!receiverId) {
    res.status(400).json({ error: 'Receiver ID is required' });
    return;
  }

  const finalSenderId = senderId || user.id;

  if (checkBlocked(finalSenderId, receiverId)) {
    res.status(403).json({ error: 'You cannot message this user due to a block' });
    return;
  }

  const newMessage: Message = {
    id: 'msg-' + Math.random().toString(36).substr(2, 9),
    senderId: finalSenderId,
    receiverId,
    text: text || '',
    mediaUrl,
    mediaType,
    emoji,
    gif,
    isRead: false,
    isDelivered: true,
    createdAt: new Date().toISOString()
  };

  db.saveMessage(newMessage);

  // Clear typing status on message send
  typingMap.delete(`${finalSenderId}_${receiverId}`);

  // Clear previous unread message notification from same sender to prevent duplicates
  const existingUnreadNotifs = db.getNotifications().filter(
    n => n.recipientId === receiverId && n.senderId === user.id && n.type === 'message' && !n.isRead
  );
  existingUnreadNotifs.forEach(n => db.deleteNotification(n.id));

  // Notify recipient about new message
  db.saveNotification({
    id: 'ntf-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
    recipientId: receiverId,
    senderId: user.id,
    senderName: user.username,
    senderAvatar: user.profilePic,
    type: 'message',
    message: `sent you a message: "${text ? text.slice(0, 30) : 'media attachment'}"`,
    isRead: false,
    createdAt: new Date().toISOString(),
    relatedId: user.id
  });

  res.status(201).json({ success: true, message: newMessage });
  return;
});

// Delete message
apiRouter.delete('/messages/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const messages = db.getMessages();
  const msg = messages.find(m => m.id === req.params.id);

  if (!msg) {
    res.status(404).json({ error: 'Message not found' });
    return;
  }
  if (msg.senderId !== user.id) {
    res.status(403).json({ error: 'Unauthorized to delete this message' });
    return;
  }

  // Update text to "This message was unsent"
  msg.text = 'This message was unsent';
  msg.mediaUrl = undefined;
  msg.gif = undefined;
  msg.emoji = undefined;

  db.updateMessage(msg);
  res.json({ success: true, message: msg });
  return;
});

// ==========================================
// 4. STORIES ENDPOINTS
// ==========================================

apiRouter.get('/stories', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const stories = db.getStories();
  
  // Filter active stories (within 24 hours) and exclude blocked users
  const activeStories = stories.filter(s => {
    const ageMs = Date.now() - new Date(s.createdAt).getTime();
    return ageMs < 24 * 60 * 60 * 1000 && !checkBlocked(user.id, s.userId);
  });

  // Strip seenDetails for stories that do not belong to the current user
  const sanitizedStories = activeStories.map(s => {
    if (s.userId !== user.id) {
      const { seenDetails, ...rest } = s;
      return rest;
    }
    return s;
  });

  res.json({ stories: sanitizedStories });
  return;
});

apiRouter.post('/stories', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { mediaUrl, type } = req.body;

  if (!mediaUrl) {
    res.status(400).json({ error: 'Media URL is required for stories' });
    return;
  }

  const newStory: Story = {
    id: 'str-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9),
    userId: user.id,
    username: user.username,
    userAvatar: user.profilePic,
    mediaUrl,
    type: type || 'image',
    createdAt: new Date().toISOString(),
    seenBy: []
  };

  db.saveStory(newStory);
  res.status(201).json({ success: true, story: newStory });
  return;
});

apiRouter.post('/stories/:id/view', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const stories = db.getStories();
  const story = stories.find(s => s.id === req.params.id);

  if (!story) {
    res.status(404).json({ error: 'Story not found' });
    return;
  }

  if (checkBlocked(user.id, story.userId)) {
    res.status(403).json({ error: 'You cannot view stories of blocked users' });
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

  const alreadySeen = story.seenDetails.some(d => d.userId === user.id);
  if (!alreadySeen) {
    story.seenDetails.push({
      userId: user.id,
      username: user.username,
      userAvatar: user.profilePic || '',
      seenAt: new Date().toISOString()
    });
    updated = true;
  }

  if (updated) {
    db.updateStory(story);
  }

  res.json({
    success: true,
    seenBy: story.seenBy,
    seenDetails: story.userId === user.id ? story.seenDetails : undefined
  });
  return;
});

// ==========================================
// 5. MARKETPLACE ENDPOINTS
// ==========================================

apiRouter.get('/marketplace', authenticateToken, (req: Request, res: Response) => {
  const { category, q, location } = req.query;
  let items = db.getMarketplace();

  if (category) {
    items = items.filter(i => i.category.toLowerCase() === (category as string).toLowerCase());
  }

  if (q) {
    const query = (q as string).toLowerCase();
    items = items.filter(i => i.title.toLowerCase().includes(query) || i.description.toLowerCase().includes(query));
  }

  if (location) {
    const loc = (location as string).toLowerCase();
    items = items.filter(i => i.location.toLowerCase().includes(loc));
  }

  return res.json({ items });
});

apiRouter.post('/marketplace', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { title, description, price, category, mediaUrls, location } = req.body;

  if (!title || !price || !category || !mediaUrls || mediaUrls.length === 0) {
    return res.status(400).json({ error: 'Title, price, category, and at least one image are required' });
  }

  const newItem: MarketplaceItem = {
    id: 'mkt-' + Math.random().toString(36).substr(2, 9),
    title,
    description: description || '',
    price: Number(price),
    category,
    mediaUrls,
    sellerId: user.id,
    sellerName: user.username,
    sellerAvatar: user.profilePic,
    location: location || 'Unknown Location',
    createdAt: new Date().toISOString()
  };

  db.saveMarketplace(newItem);
  return res.status(201).json({ success: true, item: newItem });
});

apiRouter.delete('/marketplace/:id', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const items = db.getMarketplace();
  const item = items.find(i => i.id === req.params.id);

  if (!item) return res.status(404).json({ error: 'Item not found' });
  if (item.sellerId !== user.id && user.id !== 'usr-admin') {
    return res.status(403).json({ error: 'Unauthorized to delete this product listing' });
  }

  db.deleteMarketplace(item.id);
  return res.json({ success: true, message: 'Item listing deleted' });
});

// ==========================================
// 6. PAGES AND GROUPS
// ==========================================

// Pages List & Create
apiRouter.get('/pages', authenticateToken, (req: Request, res: Response) => {
  return res.json({ pages: db.getPages() });
});

apiRouter.post('/pages', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { name, category, bio, coverPhoto, profilePic } = req.body;

  if (!name || !category) return res.status(400).json({ error: 'Page name and category are required' });

  const newPage: Page = {
    id: 'pg-' + Math.random().toString(36).substr(2, 9),
    name,
    category,
    bio: bio || '',
    coverPhoto: coverPhoto || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800',
    profilePic: profilePic || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(name)}`,
    creatorId: user.id,
    followersCount: 1,
    followers: [user.id],
    posts: [],
    invitees: [],
    createdAt: new Date().toISOString()
  };

  db.savePage(newPage);
  return res.status(201).json({ success: true, page: newPage });
});

// Follow Page
apiRouter.post('/pages/:id/follow', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const page = db.getPages().find(p => p.id === req.params.id);

  if (!page) return res.status(404).json({ error: 'Page not found' });

  if (page.followers.includes(user.id)) {
    page.followers = page.followers.filter(id => id !== user.id);
  } else {
    page.followers.push(user.id);
  }

  page.followersCount = page.followers.length;
  db.savePage(page);

  return res.json({ success: true, followers: page.followers });
});

// Groups List & Create
apiRouter.get('/groups', authenticateToken, (req: Request, res: Response) => {
  return res.json({ groups: db.getGroups() });
});

apiRouter.post('/groups', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { name, description, privacy, coverPhoto } = req.body;

  if (!name) return res.status(400).json({ error: 'Group name is required' });

  const newGroup: Group = {
    id: 'grp-' + Math.random().toString(36).substr(2, 9),
    name,
    description: description || '',
    privacy: privacy || 'public',
    coverPhoto: coverPhoto || 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800',
    creatorId: user.id,
    members: [user.id],
    admins: [user.id],
    moderators: [],
    posts: [],
    createdAt: new Date().toISOString()
  };

  db.saveGroup(newGroup);
  return res.status(201).json({ success: true, group: newGroup });
});

// Join / Leave Group
apiRouter.post('/groups/:id/join', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const group = db.getGroups().find(g => g.id === req.params.id);

  if (!group) return res.status(404).json({ error: 'Group not found' });

  if (group.members.includes(user.id)) {
    group.members = group.members.filter(id => id !== user.id);
    group.admins = group.admins.filter(id => id !== user.id);
    group.moderators = group.moderators.filter(id => id !== user.id);
  } else {
    group.members.push(user.id);
  }

  db.saveGroup(group);
  return res.json({ success: true, members: group.members });
});

// ==========================================
// 7. EVENTS ENDPOINTS
// ==========================================

apiRouter.get('/events', authenticateToken, (req: Request, res: Response) => {
  return res.json({ events: db.getEvents() });
});

apiRouter.post('/events', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { title, description, date, location } = req.body;

  if (!title || !date || !location) return res.status(400).json({ error: 'Title, date, and location are required' });

  const newEvent: Event = {
    id: 'evt-' + Math.random().toString(36).substr(2, 9),
    title,
    description: description || '',
    date,
    location,
    creatorId: user.id,
    creatorName: user.username,
    interested: [],
    attending: [user.id],
    invitees: [],
    calendarReminder: true,
    createdAt: new Date().toISOString()
  };

  db.saveEvent(newEvent);
  return res.status(201).json({ success: true, event: newEvent });
});

// Respond Attending / Interested
apiRouter.post('/events/:id/respond', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const event = db.getEvents().find(e => e.id === req.params.id);
  const { status } = req.body; // 'attending' | 'interested' | 'none'

  if (!event) return res.status(404).json({ error: 'Event not found' });

  event.attending = event.attending.filter(id => id !== user.id);
  event.interested = event.interested.filter(id => id !== user.id);

  if (status === 'attending') {
    event.attending.push(user.id);
  } else if (status === 'interested') {
    event.interested.push(user.id);
  }

  db.saveEvent(event);
  return res.json({ success: true, attending: event.attending, interested: event.interested });
});

// ==========================================
// 8. NOTIFICATIONS ENDPOINTS
// ==========================================

apiRouter.get('/notifications', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const notifications = db.getNotifications().filter(n => n.recipientId === user.id);
  return res.json({ notifications });
});

apiRouter.post('/notifications/read', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const notifications = db.getNotifications().filter(n => n.recipientId === user.id);
  
  notifications.forEach(n => {
    n.isRead = true;
    db.updateNotification(n);
  });

  return res.json({ success: true });
});

apiRouter.post('/notifications/clear', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  db.clearAllNotifications(user.id);
  return res.json({ success: true });
});

// ==========================================
// 9. REPORTS & ADMIN SYSTEM
// ==========================================

// Create a user report
apiRouter.post('/reports', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  const { reportedId, type, reason } = req.body;

  if (!reportedId || !type || !reason) return res.status(400).json({ error: 'Reported element ID, type, and reason are required' });

  const newReport: Report = {
    id: 'rep-' + Math.random().toString(36).substr(2, 9),
    reporterId: user.id,
    reportedId,
    type,
    reason,
    status: 'pending',
    createdAt: new Date().toISOString()
  };

  db.saveReport(newReport);
  return res.status(201).json({ success: true, report: newReport });
});

// Admin metrics (only if user has Admin role, e.g. username 'admin')
apiRouter.get('/admin/metrics', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') {
    return res.status(403).json({ error: 'Unauthorized to view administrator dashboard' });
  }

  const users = db.getUsers();
  const posts = db.getPosts();
  const reports = db.getReports();
  const settings = db.getSettings();

  const totalUsers = users.length;
  const totalPosts = posts.length;
  const activeReports = reports.filter(r => r.status === 'pending').length;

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

// Admin list users
apiRouter.get('/admin/users', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const users = db.getUsers().map(({ passwordHash: _, ...rest }) => rest);
  return res.json({ users });
});

// Admin list pending reports mapped to reported posts/content
apiRouter.get('/admin/reports', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const reports = db.getReports().filter(r => r.status === 'pending');
  const posts = db.getPosts();
  const users = db.getUsers();

  // Group by reportedId to avoid duplicate post entries
  const groups: Record<string, typeof reports> = {};
  reports.forEach(r => {
    if (!groups[r.reportedId]) {
      groups[r.reportedId] = [];
    }
    groups[r.reportedId].push(r);
  });

  const reportedPostsList = Object.keys(groups).map(postId => {
    const postReports = groups[postId];
    const post = posts.find(p => p.id === postId);
    const author = post ? users.find(u => u.id === post.userId) : null;

    const reportedBy = postReports.map(r => {
      const repUser = users.find(u => u.id === r.reporterId);
      return repUser ? repUser.username : 'Anonymous';
    });

    return {
      id: postId,
      authorName: author ? author.username : 'System Generated',
      authorPic: author ? author.profilePic : '',
      text: post ? post.text : `Reported item with reason: ${postReports[0].reason}`,
      reportsCount: postReports.length,
      reportedBy
    };
  });

  return res.json({ reports: reportedPostsList });
});

// Admin user lock action
apiRouter.post('/admin/users/:id/toggle-lock', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const targetUser = db.getUserById(req.params.id);
  if (!targetUser) return res.status(404).json({ error: 'User not found' });

  targetUser.isLocked = !targetUser.isLocked;
  db.saveUser(targetUser);

  return res.json({ success: true, isLocked: targetUser.isLocked });
});

// Admin user verification toggle action
apiRouter.post('/admin/users/:id/toggle-verify', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const targetUser = db.getUserById(req.params.id);
  if (!targetUser) return res.status(404).json({ error: 'User not found' });

  targetUser.verifyBadge = !targetUser.verifyBadge;
  db.saveUser(targetUser);

  return res.json({ success: true, verifyBadge: targetUser.verifyBadge });
});

// Admin dismiss reports action
apiRouter.delete('/admin/reports/:postId/dismiss', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const postId = req.params.postId;
  const reports = db.getReports();
  reports.forEach(r => {
    if (r.reportedId === postId && r.status === 'pending') {
      r.status = 'dismissed';
      db.updateReport(r);
    }
  });

  return res.json({ success: true });
});

// Admin delete reported post action
apiRouter.delete('/admin/reports/:postId/delete', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const postId = req.params.postId;
  db.deletePost(postId);

  const reports = db.getReports();
  reports.forEach(r => {
    if (r.reportedId === postId && r.status === 'pending') {
      r.status = 'resolved';
      db.updateReport(r);
    }
  });

  return res.json({ success: true });
});

// Admin Action: Resolve Report
apiRouter.post('/admin/reports/:id/resolve', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const { status } = req.body; // 'resolved' | 'dismissed'
  const reports = db.getReports();
  const report = reports.find(r => r.id === req.params.id);

  if (!report) return res.status(404).json({ error: 'Report not found' });

  report.status = status || 'resolved';
  db.updateReport(report);

  return res.json({ success: true, report });
});

// Admin Action: Update Site Settings
apiRouter.put('/admin/settings', authenticateToken, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.id !== 'usr-admin') return res.status(403).json({ error: 'Admin only action' });

  const { siteName, maintenanceMode, allowSignups, defaultTheme } = req.body;
  const settings = db.getSettings();

  if (siteName !== undefined) settings.siteName = siteName;
  if (maintenanceMode !== undefined) settings.maintenanceMode = maintenanceMode;
  if (allowSignups !== undefined) settings.allowSignups = allowSignups;
  if (defaultTheme !== undefined) settings.defaultTheme = defaultTheme;

  db.saveSettings(settings);
  return res.json({ success: true, settings });
});

export default apiRouter;
