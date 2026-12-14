import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  updateProfile,
  signOut
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js";
import {
  doc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js";

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const message = document.getElementById("authMessage");

function showError(error) {
  const messages = {
    "auth/invalid-credential": "Email hoặc mật khẩu không chính xác.",
    "auth/email-already-in-use": "Email này đã được đăng ký.",
    "auth/invalid-email": "Địa chỉ email không hợp lệ.",
    "auth/weak-password": "Mật khẩu phải có ít nhất 6 ký tự.",
    "auth/network-request-failed": "Lỗi mạng. Vui lòng thử lại."
  };
  message.textContent = messages[error.code] || "Có lỗi xảy ra: " + error.message;
}

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = document.getElementById("loginButton");
    button.disabled = true;
    button.textContent = "Đang đăng nhập...";
    message.textContent = "";

    try {
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;
      await signInWithEmailAndPassword(auth, email, password);
      window.location.replace("chatbot.html");
    } catch (error) {
      console.error("Login error:", error);
      showError(error);
      button.disabled = false;
      button.textContent = "Đăng nhập";
    }
  });
}

if (registerForm) {
  registerForm.addEventListener("submit", async event => {
    event.preventDefault();

    const nickname = document.getElementById("nickname").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;
    const button = document.getElementById("registerButton");

    message.textContent = "";
    if (password !== confirmPassword) {
      message.textContent = "Mật khẩu xác nhận không khớp.";
      return;
    }
    if (!nickname) {
      message.textContent = "Vui lòng nhập biệt danh.";
      return;
    }

    button.disabled = true;
    button.textContent = "Đang tạo tài khoản...";

    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName: nickname });

      try {
        await setDoc(doc(db, "users", credential.user.uid), {
          nickname,
          email,
          createdAt: serverTimestamp()
        });
      } catch (firestoreError) {
        // Auth account has already been created; don't hide this partial success.
        console.error("Không lưu được hồ sơ Firestore:", firestoreError);
        message.textContent = "Tài khoản đã tạo nhưng chưa lưu được hồ sơ Firestore. Kiểm tra Firestore Rules.";
        button.disabled = false;
        button.textContent = "Thử lưu hồ sơ lại";
        button.onclick = async clickEvent => {
          clickEvent.preventDefault();
          button.disabled = true;
          try {
            await setDoc(doc(db, "users", credential.user.uid), {
              nickname, email, createdAt: serverTimestamp()
            });
            await signOut(auth);
            window.location.replace("index.html");
          } catch (retryError) {
            showError(retryError);
            button.disabled = false;
          }
        };
        return;
      }

      await signOut(auth);
      window.location.replace("index.html");
    } catch (error) {
      console.error("Register error:", error);
      showError(error);
      button.disabled = false;
      button.textContent = "Đăng ký";
    }
  });
}
