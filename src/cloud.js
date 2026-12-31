import { auth } from "./firebase.js";

import {
  getFirestore,
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const db = getFirestore();

function projectCollection(uid) {
  if (!uid) {
    throw new Error("Chưa xác định tài khoản.");
  }
  
  return collection(
    db,
    "users",
    uid,
    "projects"
  );
}

export async function loadCloudProjects(uid) {
  const snapshot = await getDocs(
    projectCollection(uid)
  );
  
  return snapshot.docs.map(item => item.data());
}

export async function saveCloudProject(uid, project) {
  if (!uid || !project || !project.id) {
    throw new Error("Project không hợp lệ.");
  }
  
  await setDoc(
    doc(db, "users", uid, "projects", project.id),
    project
  );
  
  return true;
}

export async function deleteCloudProject(uid, projectId) {
  await deleteDoc(
    doc(db, "users", uid, "projects", projectId)
  );
  
  return true;
}

export async function uploadAllProjects(uid, projects) {
  for (const project of projects) {
    await saveCloudProject(uid, project);
  }
  
  return true;
}

// Đồng bộ toàn bộ danh sách và xóa project không còn tồn tại.
export async function syncCloudProjects(uid, projects) {
  if (!uid) {
    throw new Error("Chưa đăng nhập.");
  }
  
  const collectionRef = projectCollection(uid);
  
  const snapshot = await getDocs(collectionRef);
  
  const localIds = new Set(
    projects.map(project => project.id)
  );
  
  const batch = writeBatch(db);
  
  snapshot.docs.forEach(item => {
    if (!localIds.has(item.id)) {
      batch.delete(item.ref);
    }
  });
  
  projects.forEach(project => {
    if (!project.id) return;
    
    const ref = doc(
      db,
      "users",
      uid,
      "projects",
      project.id
    );
    
    batch.set(ref, project);
  });
  
  await batch.commit();
  
  return true;
}

export function getLocalOwner() {
  return localStorage.getItem(
    "pystudio_local_owner"
  );
}

export function setLocalOwner(uid) {
  localStorage.setItem(
    "pystudio_local_owner",
    uid
  );
}