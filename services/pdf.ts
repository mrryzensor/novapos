import { jsPDF } from 'jspdf';
import { CartItem } from '../types';

export const generateSalePdf = (items: CartItem[], total: number) => {
  const doc = new jsPDF();
  let y = 10;

  doc.setFontSize(16);
  doc.text('Comprobante de Venta', 10, y);
  y += 10;

  const date = new Date().toLocaleString();
  doc.setFontSize(10);
  doc.text(`Fecha: ${date}`, 10, y);
  y += 8;

  doc.text('Detalle:', 10, y);
  y += 6;

  doc.setFontSize(9);
  items.forEach((item) => {
    if (y > 270) {
      doc.addPage();
      y = 10;
    }
    const line = `${item.quantity} x ${item.name} (${item.sku}) - ${item.sell_price.toFixed(2)}`;
    doc.text(line, 10, y);
    y += 5;
  });

  y += 5;
  doc.setFontSize(12);
  doc.text(`TOTAL: ${total.toFixed(2)}`, 10, y);

  doc.save(`venta-${Date.now()}.pdf`);
};
