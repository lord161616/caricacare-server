// server.js
const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");
const bodyParser = require("body-parser");
const serviceAccount = require("./serviceAccountKey.json");

// Initialize Firebase Admin SDK
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const app = express();
// ✅ Use env PORT for hosting, fallback to 5000 locally
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(bodyParser.json());

// Test endpoint
app.get("/", (req, res) => {
  res.send("CaricaCare Admin Server is running");
});

// Endpoint to delete user by UID
app.post("/delete-user", async (req, res) => {
  const { uid } = req.body;

  if (!uid) return res.status(400).json({ error: "UID is required" });

  try {
    // Delete user from Firebase Authentication
    await admin.auth().deleteUser(uid);

    // Delete user document from Firestore
    const db = admin.firestore();
    await db.collection("users").doc(uid).delete();

    res.json({ message: "User deleted successfully" });
  } catch (error) {
    console.error("Error deleting user:", error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint to create a post
app.post("/api/posts", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    const { title, content, category, tags } = req.body;

    const db = admin.firestore();
    const newPost = {
      userId: decoded.uid,
      authorName: decoded.name || "Anonymous",
      title,
      content,
      category,
      tags: tags || [],
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      likes: 0,
      status: "approved",
    };

    const docRef = await db.collection("posts").add(newPost);
    res.json({ message: "Post created", id: docRef.id });
  } catch (err) {
    console.error("Error creating post:", err);
    res.status(500).json({ error: "Failed to create post" });
  }
});

// Endpoint to update/edit a post
app.put("/api/posts/:id", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  const { id } = req.params;
  const { title, content, category, tags } = req.body;

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    const db = admin.firestore();
    const postRef = db.collection("posts").doc(id);
    const snapshot = await postRef.get();

    if (!snapshot.exists) return res.status(404).json({ error: "Post not found" });
    if (snapshot.data().userId !== decoded.uid)
      return res.status(403).json({ error: "You can only edit your own posts" });

    // Save current post to history subcollection
    await postRef.collection("history").add({
      title: snapshot.data().title,
      content: snapshot.data().content,
      category: snapshot.data().category,
      tags: snapshot.data().tags,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Update post
    await postRef.update({
      title,
      content,
      category,
      tags: tags || [],
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    res.json({ message: "Post updated successfully" });
  } catch (err) {
    console.error("Error updating post:", err);
    res.status(500).json({ error: "Failed to update post" });
  }
});

// Endpoint to delete a post (soft delete)
app.delete("/api/posts/:id", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  const { id } = req.params;

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    const db = admin.firestore();
    const postRef = db.collection("posts").doc(id);
    const snapshot = await postRef.get();

    if (!snapshot.exists) return res.status(404).json({ error: "Post not found" });
    if (snapshot.data().userId !== decoded.uid)
      return res.status(403).json({ error: "You can only delete your own posts" });

    await postRef.update({
      status: "deleted",
      deletedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    res.json({ message: "Post deleted successfully" });
  } catch (err) {
    console.error("Error deleting post:", err);
    res.status(500).json({ error: "Failed to delete post" });
  }
});

// Start server
// ✅ Listen on 0.0.0.0 for hosting platforms
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
