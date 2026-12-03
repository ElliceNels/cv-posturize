const BEEP_FREQUENCY_HZ = 1448;
const BEEP_GAIN = 1.5;
const BEEP_END_GAIN = 0.01;
const BEEP_DURATION_S = 1;

let audioContext = null;

function preparePostureReminderAudio() {
  if (!window.AudioContext) {
    window.alert("This browser does not support audible reminders.");
    return;
  }

  try {
    if (!audioContext) {
      audioContext = new window.AudioContext();
    }
    if (audioContext.state !== "running") {
      audioContext.resume().catch(() => {
        window.alert("Could not enable audio reminders in this browser.");
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    window.alert(`Could not enable audio reminders: ${message}`);
  }
}

function playPostureReminder() {
  if (!audioContext || audioContext.state !== "running") {
    window.alert("Reminder audio is unavailable. Start the camera and try again.");
    return;
  }

  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const volume = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(BEEP_FREQUENCY_HZ, now);
  volume.gain.setValueAtTime(BEEP_GAIN, now);
  volume.gain.exponentialRampToValueAtTime(BEEP_END_GAIN, now + BEEP_DURATION_S);
  oscillator.connect(volume);
  volume.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + BEEP_DURATION_S);
}

window.preparePostureReminderAudio = preparePostureReminderAudio;
window.playPostureReminder = playPostureReminder;
