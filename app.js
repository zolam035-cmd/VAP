
/************************************************************
 * VAP SOCIAL PLATFORM
 * COMPLETE FIXED APP.JS
 * Supabase + Mux HLS + GitHub Pages
 * Version 2.0
 ************************************************************/

(() => {
"use strict";

/* ================= CONFIG ================= */

const cfg = window.VAP_CONFIG || {};
const $ = id => document.getElementById(id);

const supabaseLib = window.supabase;

const configReady =
  supabaseLib &&
  cfg.SUPABASE_URL &&
  cfg.SUPABASE_ANON_KEY &&
  !cfg.SUPABASE_URL.includes("YOUR-PROJECT") &&
  !cfg.SUPABASE_ANON_KEY.includes("YOUR_SUPABASE");

const db = configReady
  ? supabaseLib.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    )
  : null;

const MUX_ENDPOINT = cfg.MUX_UPLOAD_ENDPOINT || "";

let user = null;
let profile = null;
let authMode = "login";
let feedMode = "latest";
let videos = [];
let currentSearch = "";
let loadingFeed = false;
let authListenerReady = false;

const MAX_VIDEO_SIZE = 500 * 1024 * 1024;

/* ================= HELPERS ================= */

const esc = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

const initials = value =>
  (value || "V").trim().slice(0, 1).toUpperCase();

function toast(message) {
  const element = $("toast");
  if (!element) return;

  element.textContent = message;
  element.classList.add("show");

  setTimeout(() => {
    element.classList.remove("show");
  }, 3000);
}

function showError(message) {
  console.error("[VAP]", message);
  toast(message);
}

function setHTML(id, html) {
  const element = $(id);
  if (element) element.innerHTML = html;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function requireDatabase() {
  if (!db) {
    toast("Supabase configuration is missing.");
    return false;
  }
  return true;
}

function requireLogin() {
  if (!user) {
    openAuth();
    return false;
  }
  return true;
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString();
}

/* ================= AUTH ================= */

async function getSession() {
  if (!db) {
    syncAuth();
    setText("feed", "Supabase configuration required.");
    return;
  }

  try {
    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    user = data.session?.user || null;
    profile = null;

    if (user) {
      const result = await db
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (result.error) {
        console.error("Profile error:", result.error);
      } else {
        profile = result.data;
      }
    }

    syncAuth();
    await loadFeed();

  } catch (error) {
    showError(error.message);
  }
}

function syncAuth() {
  if ($("authOpen")) {
    $("authOpen").classList.toggle("hidden", !!user);
  }

  if ($("profileTop")) {
    $("profileTop").classList.toggle("hidden", !user);

    if (user) {
      $("profileTop").textContent =
        initials(profile?.display_name || user.email);
    }
  }
}

function openAuth() {
  authMode = "login";
  renderAuth();

  $("authModal")?.classList.add("show");
}

function renderAuth() {
  setText(
    "authTitle",
    authMode === "login"
      ? "Welcome back"
      : "Create your account"
  );

  $("authName")?.classList.toggle(
    "hidden",
    authMode === "login"
  );

  if ($("authName")) {
    $("authName").required = authMode === "signup";
  }

  setText(
    "authSubmit",
    authMode === "login"
      ? "Sign in"
      : "Create account"
  );

  setText(
    "authSwitchText",
    authMode === "login"
      ? "New to VAP?"
      : "Already have an account?"
  );

  setText(
    "authSwitch",
    authMode === "login"
      ? "Create account"
      : "Sign in"
  );

  setText("authMessage", "");
}

$("authOpen")?.addEventListener("click", openAuth);

$("authSwitch")?.addEventListener("click", () => {
  authMode = authMode === "login"
    ? "signup"
    : "login";

  renderAuth();
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => {
    $(button.dataset.close)?.classList.remove("show");
  });
});

$("authForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  if (!requireDatabase()) return;

  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;

  const submit = $("authSubmit");
  submit.disabled = true;

  try {
    let result;

    if (authMode === "signup") {
      const name = $("authName").value.trim();

      if (!name) {
        throw new Error("Enter your name.");
      }

      result = await db.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: name
          }
        }
      });

    } else {
      result = await db.auth.signInWithPassword({
        email,
        password
      });
    }

    if (result.error) throw result.error;

    if (authMode === "signup" && !result.data.session) {
      setText(
        "authMessage",
        "Check your email to confirm your account, then sign in."
      );
      return;
    }

    user = result.data.user;

    await getSession();

    $("authModal")?.classList.remove("show");

    toast("Welcome to VAP!");

  } catch (error) {
    setText("authMessage", error.message);
  } finally {
    submit.disabled = false;
  }
});

/* ================= NAVIGATION ================= */

function page(id) {
  document.querySelectorAll(".page").forEach(element => {
    element.classList.toggle(
      "active",
      element.id === id
    );
  });

  document.querySelectorAll(".nav-item").forEach(element => {
    element.classList.toggle(
      "active",
      element.dataset.page === id
    );
  });

  if (id === "profilePage") {
    showProfile(user?.id);
  }

  if (id === "adminPage") {
    loadAdmin();
  }

  if (id === "feedPage") {
    loadFeed();
  }
}

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    const target = button.dataset.page;

    if (target === "uploadPage" && !user) {
      openAuth();
      return;
    }

    page(target);
  });
});

$("profileTop")?.addEventListener("click", () => {
  page("profilePage");
});

$("searchOpen")?.addEventListener("click", () => {
  page("searchPage");
});

/* ================= VIDEO FEED ================= */

async function loadFeed() {
  if (!requireDatabase() || loadingFeed) return;

  loadingFeed = true;

  const box = $("feed");

  if (box) {
    box.innerHTML = `
      <div class="empty">
        <div class="spinner"></div>
        <p>Loading VAP videos...</p>
      </div>`;
  }

  try {
    let query = db
      .from("videos")
      .select(`
        id,
        user_id,
        title,
        caption,
        tags,
        playback_id,
        status,
        created_at,
        profiles(display_name,avatar_url)
      `)
      .eq("status", "ready")
      .order("created_at", { ascending: false })
      .limit(30);

    if (feedMode === "following") {
      if (!user) {
        setHTML(
          "feed",
          '<div class="empty">Sign in to see creators you follow.</div>'
        );
        return;
      }

      const { data, error } = await db
        .from("follows")
        .select("following_id")
        .eq("follower_id", user.id);

      if (error) throw error;

      const ids = (data || []).map(item => item.following_id);

      if (!ids.length) {
        setHTML(
          "feed",
          '<div class="empty">Follow creators to see their videos here.</div>'
        );
        return;
      }

      query = query.in("user_id", ids);
    }

    const { data, error } = await query;

    if (error) throw error;

    videos = data || [];

    renderFeed();

  } catch (error) {
    console.error("Feed error:", error);

    setHTML(
      "feed",
      `<div class="empty">
        <h3>Could not load videos</h3>
        <p>${esc(error.message)}</p>
        <button class="gold-btn" id="retryFeed">Try again</button>
      </div>`
    );

    $("retryFeed")?.addEventListener("click", loadFeed);

  } finally {
    loadingFeed = false;
  }
}

function renderFeed() {
  const box = $("feed");
  if (!box) return;

  if (!videos.length) {
    box.innerHTML = `
      <div class="empty">
        <div class="empty-icon">▶</div>
        <h3>No videos yet</h3>
        <p>Be the first creator on VAP.</p>
      </div>`;
    return;
  }

  box.innerHTML = videos.map(video => `
    <article class="video-card" data-id="${esc(video.id)}">

      <div class="video-wrap">
        <video
          controls
          playsinline
          preload="metadata"
          data-playback="${esc(video.playback_id)}"
          poster="https://image.mux.com/${encodeURIComponent(video.playback_id)}/thumbnail.webp?time=1">
        </video>
      </div>

      <div class="video-meta">

        <div class="video-author">
          <span class="avatar">
            ${esc(initials(video.profiles?.display_name))}
          </span>

          <button class="action author-link"
            data-user="${esc(video.user_id)}">
            ${esc(video.profiles?.display_name || "VAP Creator")}
          </button>
        </div>

        <p class="caption">
          ${esc(video.caption || video.title || "")}
        </p>

        <div class="tags">
          ${esc((video.tags || []).map(tag => "#" + tag).join(" "))}
        </div>

        <div class="video-actions">
          <button class="action like-btn"
            data-video="${esc(video.id)}">
            ♡ Like
          </button>

          <button class="action comment-btn"
            data-video="${esc(video.id)}">
            ▢ Comment
          </button>

          <button class="action follow-btn"
            data-user="${esc(video.user_id)}">
            ＋ Follow
          </button>

          <button class="action report-btn"
            data-video="${esc(video.id)}">
            ⚑ Report
          </button>
        </div>

        <div class="comment-area"
          id="comments-${esc(video.id)}">
        </div>

      </div>
    </article>
  `).join("");

  initializePlayers();

  box.querySelectorAll(".like-btn").forEach(button => {
    button.onclick = () =>
      likeVideo(button.dataset.video, button);
  });

  box.querySelectorAll(".comment-btn").forEach(button => {
    button.onclick = () =>
      commentVideo(button.dataset.video);
  });

  box.querySelectorAll(".follow-btn").forEach(button => {
    button.onclick = () =>
      followUser(button.dataset.user);
  });

  box.querySelectorAll(".author-link").forEach(button => {
    button.onclick = () =>
      showProfile(button.dataset.user);
  });

  box.querySelectorAll(".report-btn").forEach(button => {
    button.onclick = () =>
      reportVideo(button.dataset.video);
  });
}

function initializePlayers() {
  document.querySelectorAll("video[data-playback]").forEach(video => {
    const playbackId = video.dataset.playback;

    if (!playbackId) return;

    const source =
      `https://stream.mux.com/${encodeURIComponent(playbackId)}.m3u8`;

    if (window.Hls && Hls.isSupported()) {
      const player = new Hls({
        maxBufferLength: 20
      });

      player.loadSource(source);
      player.attachMedia(video);

      player.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          console.error("Mux playback error:", data);
        }
      });

    } else if (
      video.canPlayType("application/vnd.apple.mpegurl")
    ) {
      video.src = source;
    }
  });
}

document.querySelectorAll("[data-feed]").forEach(button => {
  button.addEventListener("click", () => {
    feedMode = button.dataset.feed;

    document.querySelectorAll("[data-feed]").forEach(item => {
      item.classList.toggle("active", item === button);
    });

    loadFeed();
  });
});

/* ================= LIKES ================= */

async function likeVideo(id, button) {
  if (!requireLogin()) return;

  try {
    const { data: old, error } = await db
      .from("likes")
      .select("id")
      .eq("video_id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (old) {
      const result = await db
        .from("likes")
        .delete()
        .eq("id", old.id);

      if (result.error) throw result.error;

      button.textContent = "♡ Like";
      button.classList.remove("liked");

    } else {
      const result = await db
        .from("likes")
        .insert({
          video_id: id,
          user_id: user.id
        });

      if (result.error) throw result.error;

      button.textContent = "♥ Liked";
      button.classList.add("liked");
    }

  } catch (error) {
    showError(error.message);
  }
}

/* ================= COMMENTS ================= */

async function commentVideo(id) {
  if (!requireLogin()) return;

  const area = $("comments-" + id);
  if (!area) return;

  area.innerHTML = `
    <input class="field"
      id="comment-input-${esc(id)}"
      maxlength="1000"
      placeholder="Write a comment...">

    <button class="gold-btn small"
      id="comment-send-${esc(id)}">
      Post
    </button>

    <div id="comment-list-${esc(id)}"></div>
  `;

  try {
    const { data, error } = await db
      .from("comments")
      .select("id,body,created_at,profiles(display_name)")
      .eq("video_id", id)
      .order("created_at", { ascending: true })
      .limit(30);

    if (error) throw error;

    setHTML(
      "comment-list-" + id,
      (data || []).map(comment => `
        <p class="tiny">
          <b>${esc(comment.profiles?.display_name || "User")}:</b>
          ${esc(comment.body)}
        </p>
      `).join("")
    );

  } catch (error) {
    showError(error.message);
  }

  $("comment-send-" + id).onclick = async () => {
    const input = $("comment-input-" + id);
    const body = input?.value.trim();

    if (!body) return;

    try {
      const { error } = await db
        .from("comments")
        .insert({
          video_id: id,
          user_id: user.id,
          body
        });

      if (error) throw error;

      commentVideo(id);

    } catch (error) {
      showError(error.message);
    }
  };
}

/* ================= FOLLOW ================= */

async function followUser(id) {
  if (!requireLogin()) return;

  if (id === user.id) {
    toast("That is your profile.");
    return;
  }

  try {
    const { data: old, error } = await db
      .from("follows")
      .select("follower_id")
      .eq("follower_id", user.id)
      .eq("following_id", id)
      .maybeSingle();

    if (error) throw error;

    if (old) {
      const result = await db
        .from("follows")
        .delete()
        .eq("follower_id", user.id)
        .eq("following_id", id);

      if (result.error) throw result.error;

      toast("Unfollowed.");

    } else {
      const result = await db
        .from("follows")
        .insert({
          follower_id: user.id,
          following_id: id
        });

      if (result.error) throw result.error;

      toast("Following creator!");
    }

  } catch (error) {
    showError(error.message);
  }
}

/* ================= REPORT ================= */

async function reportVideo(id) {
  if (!requireLogin()) return;

  const reason = prompt(
    "Why are you reporting this video?"
  );

  if (!reason?.trim()) return;

  try {
    const { error } = await db
      .from("reports")
      .insert({
        reporter_id: user.id,
        video_id: id,
        reason: reason.trim().slice(0, 500)
      });

    if (error) throw error;

    toast("Report sent. Thank you.");

  } catch (error) {
    showError(error.message);
  }
}

/* ================= VIDEO UPLOAD ================= */

$("videoFile")?.addEventListener("change", () => {
  const file = $("videoFile").files[0];

  setText(
    "fileName",
    file ? file.name : ""
  );
});

$("uploadBtn")?.addEventListener("click", async () => {
  if (!requireLogin()) return;

  const file = $("videoFile").files[0];
  const title = $("videoTitle").value.trim();

  if (!file) {
    toast("Choose a video first.");
    return;
  }

  if (file.size > MAX_VIDEO_SIZE) {
    toast("Maximum file size is 500 MB.");
    return;
  }

  if (![
    "video/mp4",
    "video/quicktime",
    "video/webm"
  ].includes(file.type)) {
    toast("Choose MP4, MOV or WebM.");
    return;
  }

  if (!MUX_ENDPOINT) {
    setText(
      "uploadStatus",
      "Mux backend is not configured yet. Your video has not been uploaded."
    );

    toast("Secure Mux backend required.");
    return;
  }

  const button = $("uploadBtn");
  button.disabled = true;

  setText("uploadStatus", "Preparing secure upload...");

  try {
    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    const session = data.session;

    if (!session) {
      throw new Error("Please sign in again.");
    }

    const response = await fetch(MUX_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: title || file.name,
        caption: title,
        tags: $("videoTags").value
          .split(/[ ,#]+/)
          .filter(Boolean)
          .slice(0, 10)
      })
    });

    const output = await response.json();

    if (!response.ok) {
      throw new Error(
        output.error || "Could not create Mux upload."
      );
    }

    if (!output.uploadUrl) {
      throw new Error("Backend did not return an upload URL.");
    }

    setText(
      "uploadStatus",
      "Uploading video to Mux..."
    );

    const upload = await fetch(output.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type
      },
      body: file
    });

    if (!upload.ok) {
      throw new Error("Mux upload failed: " + upload.status);
    }

    setText(
      "uploadStatus",
      "Upload complete. Waiting for Mux processing."
    );

    toast("Video sent successfully!");

    $("videoFile").value = "";
    $("videoTitle").value = "";
    $("videoTags").value = "";

    setText("fileName", "");

  } catch (error) {
    setText("uploadStatus", error.message);
    showError(error.message);

  } finally {
    button.disabled = false;
  }
});

/* ================= PROFILE ================= */

async function showProfile(id) {
  if (!requireDatabase()) return;

  const target = id || user?.id;

  if (!target) {
    setHTML(
      "profileContent",
      '<div class="empty">Sign in to view your profile.</div>'
    );
    return;
  }

  setHTML(
    "profileContent",
    '<div class="empty"><div class="spinner"></div><p>Loading profile...</p></div>'
  );

  try {
    const { data: p, error } = await db
      .from("profiles")
      .select("*")
      .eq("id", target)
      .maybeSingle();

    if (error) throw error;

    if (!p) {
      setHTML(
        "profileContent",
        '<div class="empty">Profile not found.</div>'
      );
      return;
    }

    const [posts, followers, following] = await Promise.all([
      db.from("videos")
        .select("*", { count: "exact", head: true })
        .eq("user_id", target),

      db.from("follows")
        .select("*", { count: "exact", head: true })
        .eq("following_id", target),

      db.from("follows")
        .select("*", { count: "exact", head: true })
        .eq("follower_id", target)
    ]);

    const isOwner = user?.id === target;

    setHTML("profileContent", `
      <div class="profile-head">

        <div class="avatar profile-big">
          ${esc(initials(p.display_name))}
        </div>

        <div>
          <h2>${esc(p.display_name || "VAP Creator")}</h2>

          <div class="muted">
            @${esc((p.display_name || "creator")
              .toLowerCase().replace(/\s+/g, ""))}
          </div>

          <div class="profile-stats">
            <span><b>${posts.count || 0}</b> Videos</span>
            <span><b>${followers.count || 0}</b> Followers</span>
            <span><b>${following.count || 0}</b> Following</span>
          </div>
        </div>
      </div>

      <div class="panel">

        ${esc(p.bio || "Welcome to my VAP profile.")}

        ${isOwner ? `
          <button id="editBio" class="gold-btn full">
            Edit bio
          </button>

          <button id="signOut" class="field">
            Sign out
          </button>
        ` : user ? `
          <button id="profileFollow" class="gold-btn full">
            Follow
          </button>
        ` : ""}

      </div>

      <div class="section-head">
        <h3>Videos</h3>
      </div>

      <div class="result-list" id="profileVideos"></div>
    `);

    if (isOwner) {
      $("signOut").onclick = async () => {
        const { error } = await db.auth.signOut();

        if (error) return showError(error.message);

        user = null;
        profile = null;

        syncAuth();
        page("feedPage");

        toast("Signed out.");
      };

      $("editBio").onclick = async () => {
        const bio = prompt(
          "Your bio",
          p.bio || ""
        );

        if (bio === null) return;

        const { error } = await db
          .from("profiles")
          .update({
            bio: bio.slice(0, 160)
          })
          .eq("id", user.id);

        if (error) return showError(error.message);

        toast("Bio updated.");
        showProfile(target);
      };

    } else if (user) {
      $("profileFollow").onclick = () => followUser(target);
    }

    const { data: profileVideos, error: videoError } = await db
      .from("videos")
      .select("id,title,status,playback_id,created_at")
      .eq("user_id", target)
      .order("created_at", { ascending: false });

    if (videoError) throw videoError;

    setHTML(
      "profileVideos",
      (profileVideos || []).map(video => `
        <div class="result">
          <span>${esc(video.title || "Video")}</span>
          <span class="muted">${esc(video.status)}</span>
        </div>
      `).join("") || '<p class="muted">No videos yet.</p>'
    );

  } catch (error) {
    showError(error.message);
  }
}

/* ================= ADMIN ================= */

async function loadAdmin() {
  if (!requireDatabase()) return;

  if (!user) {
    setText("adminContent", "Sign in as an admin.");
    return;
  }

  try {
    const { data: p, error } = await db
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (p?.role !== "admin") {
      setText("adminContent", "Admin access required.");
      return;
    }

    const { data: reports, error: reportError } = await db
      .from("reports")
      .select("id,reason,created_at,videos(title)")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(50);

    if (reportError) throw reportError;

    setHTML(
      "adminContent",
      (reports || []).map(report => `
        <div class="result">
          <span>
            <b>${esc(report.videos?.title || "Video report")}</b>
            <br>
            <small>${esc(report.reason)}</small>
          </span>

          <button
            class="gold-btn small resolve"
            data-id="${esc(report.id)}">
            Resolve
          </button>
        </div>
      `).join("") || "No open reports."
    );

    document.querySelectorAll(".resolve").forEach(button => {
      button.onclick = async () => {
        try {
          const { error } = await db
            .from("reports")
            .update({ status: "reviewed" })
            .eq("id", button.dataset.id);

          if (error) throw error;

          toast("Report reviewed.");
          loadAdmin();

        } catch (error) {
          showError(error.message);
        }
      };
    });

  } catch (error) {
    showError(error.message);
  }
}

/* ================= SEARCH ================= */

$("searchInput")?.addEventListener("input", async event => {
  const term = event.target.value.trim();
  currentSearch = term;

  if (term.length < 2) {
    setHTML("searchResults", "");
    return;
  }

  if (!requireDatabase()) return;

  try {
    const { data, error } = await db
      .from("profiles")
      .select("id,display_name,bio")
      .ilike("display_name", "%" + term + "%")
      .limit(20);

    if (error) throw error;

    if (currentSearch !== term) return;

    setHTML(
      "searchResults",
      (data || []).map(p => `
        <button class="result action search-user"
          data-id="${esc(p.id)}">

          <b>${esc(p.display_name || "VAP Creator")}</b>

          <span class="muted">
            ${esc(p.bio || "")}
          </span>

        </button>
      `).join("") || '<p class="muted">No creators found.</p>'
    );

    document.querySelectorAll(".search-user").forEach(button => {
      button.onclick = () => {
        page("profilePage");
        showProfile(button.dataset.id);
      };
    });

  } catch (error) {
    showError(error.message);
  }
});

/* ================= SERVICE WORKER ================= */

// GitHub Pages project sites need relative paths.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(error => {
        console.warn("Service worker unavailable:", error);
      });
  });
}

/* ================= STARTUP ================= */

if (db && !authListenerReady) {
  authListenerReady = true;

  db.auth.onAuthStateChange((event, session) => {
    if (
      event === "INITIAL_SESSION" ||
      event === "SIGNED_IN" ||
      event === "SIGNED_OUT" ||
      event === "TOKEN_REFRESHED"
    ) {
      user = session?.user || null;

      // Load profile/feed outside the auth callback to avoid
      // holding Supabase's auth event lock during network calls.
      setTimeout(() => getSession(), 0);
    }
  });
}

if (db) {
  getSession();
} else {
  setHTML(
    "feed",
    `<div class="empty">
      <h3>Supabase setup required</h3>
      <p>Check config.js and your public Supabase credentials.</p>
    </div>`
  );

  syncAuth();
}

console.log("VAP App initialized successfully.");

})();
