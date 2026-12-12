const configuredWhatsAppNumber = (import.meta.env.VITE_REFRAY_WHATSAPP_NUMBER ?? '').replace(/\D/g, '');

export const contactConfig = {
  whatsappNumber: /^\d{8,15}$/.test(configuredWhatsAppNumber) ? configuredWhatsAppNumber : null,
};

export function whatsappHref(projectType: string | null) {
  if (!contactConfig.whatsappNumber) return null;
  const message = projectType
    ? `Hi REFRAY! I'd like to discuss a ${projectType} project.`
    : "Hi REFRAY! I'd like to discuss a website project.";
  return `https://wa.me/${contactConfig.whatsappNumber}?text=${encodeURIComponent(message)}`;
}
