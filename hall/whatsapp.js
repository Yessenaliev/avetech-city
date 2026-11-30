// Заявка уходит через WhatsApp: открывается чат с номером для заявок и готовым текстом, отправляет его сам посетитель.
// Этим файлом пользуются и зал заявок, и обычное окно заявки на сайте. Номер задаётся в prototype/js/data.js.
// Сайт ничего не хранит и никуда не передаёт сам: текст уходит в WhatsApp только по нажатию посетителя.
window.WhatsAppRequest = (() => {
  const digits = (number) => {
    let n = String(number || '').replace(/\D/g, '');
    if (n.length === 11 && n[0] === '8') n = '7' + n.slice(1);
    return n.length >= 10 ? n : '';
  };
  const line = (label, value) => (String(value || '').trim() ? `${label}: ${String(value).trim()}\n` : '');
  const text = (r) => 'Здравствуйте! Заявка с сайта AveTech.\n\n'
    + line('Направление', r.zoneTitle) + line('Кто обращается', r.roleTitle) + line('Задача', r.task) + '\n'
    + line('Имя', r.name) + line('Организация', r.org) + line('Как связаться', r.contact)
    + (r.agree ? '\nСогласие на обработку персональных данных для ответа дано.' : '');
  const link = (number, request) => {
    const to = digits(number);
    return to ? `https://wa.me/${to}?text=${encodeURIComponent(text(request))}` : '';
  };
  return { digits, text, link };
})();
