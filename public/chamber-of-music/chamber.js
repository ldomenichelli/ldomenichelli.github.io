(() => {
  const voice = document.getElementById('voice');
  const player = document.querySelector('#listening audio');

  for (const button of document.querySelectorAll('button[aria-haspopup="dialog"]')) {
    button.addEventListener('click', () => {
      if (button.dataset.voice) voice.value = button.dataset.voice;
      const dialog = document.getElementById(button.getAttribute('aria-controls'));
      if (dialog.id === 'listening') player.preload = 'metadata';
      dialog.showModal();
    });
  }

  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  }

  document.getElementById('listening').addEventListener('close', () => player.pause());
  player.addEventListener('error', () => {
    document.getElementById('record-link').hidden = false;
  });
})();
