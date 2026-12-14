// Nạp các component giao diện trước khi chạy logic chatbot.
async function loadComponents() {
  const slots = document.querySelectorAll("[data-include]");

  try {
    const htmlList = await Promise.all(
      [...slots].map(async slot => {
        const response = await fetch(slot.dataset.include);
        if (!response.ok) {
          throw new Error("Không tìm thấy " + slot.dataset.include);
        }
        return response.text();
      })
    );

    slots.forEach((slot, index) => {
      slot.outerHTML = htmlList[index];
    });

    const script = document.createElement("script");
    script.type = "module";
    script.src = "script.js";
    document.body.appendChild(script);
  } catch (error) {
    console.error(error);
    const container = document.getElementById("chatContainer");
    if (container) {
      container.innerHTML = `
        <div style="padding:24px;line-height:1.6">
          ⚠️ <b>Không tải được giao diện chatbot.</b><br>
          Hãy chạy trang bằng Live Server và kiểm tra thư mục components.
        </div>`;
    }
  }
}
loadComponents();
