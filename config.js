// Settings for the แบบฟอร์มบันทึกประวัติ web form.
// Leave API_URL empty to run in demo mode (sample people, nothing is saved).
window.APP_CONFIG = {
  // Apps Script web-app URL ending in /exec (Deploy → Manage deployments)
  API_URL: "https://script.google.com/macros/s/AKfycbweFlK-nh3imO0OiTiRU6-LXGgaA8lXy0jovFZJM0mH9-mtNu_-LvjwMlWymufnSZNdbw/exec",

  AIRPORT_TITLE: "ท่าอากาศยานแม่ฟ้าหลวง เชียงราย/ท่าอากาศยานเชียงใหม่",
  COMPANY_NAME: "บริษัท วิทยุการบินแห่งประเทศไทย จำกัด",

  // Show only people whose `airports` column contains this text (e.g. "ทชร"). Empty = everyone in the sheet.
  AIRPORT_FILTER: "",

  EDUCATION: ["ปริญญาเอก", "ปริญญาโท", "ปริญญาตรี", "ปวส. / อนุปริญญา", "ปวช.", "มัธยมศึกษาตอนปลาย"],
  RELATIONS: ["คู่สมรส", "บิดา", "มารดา", "บุตร", "พี่น้อง", "ญาติ", "เพื่อน"],
};
