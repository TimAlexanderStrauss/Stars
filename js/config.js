// Firebase-Projekt für Konten und Freunde. Ohne Projekt-ID und Schlüssel sind
// die Online-Funktionen aus, ohne googleClientId fehlt nur der Google-Login.
// Nichts davon ist geheim: Den Zugriff regelt firestore.rules.
export const FIREBASE = {
  projectId: '',
  apiKey: '',
  googleClientId: '',
};

export const HOSTS = {
  store: 'https://firestore.googleapis.com',
  auth: 'https://identitytoolkit.googleapis.com',
  token: 'https://securetoken.googleapis.com',
  google: 'https://accounts.google.com/o/oauth2/v2/auth',
};
