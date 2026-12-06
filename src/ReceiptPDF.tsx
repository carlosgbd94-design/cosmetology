import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { Payment } from './agenda';

const s = StyleSheet.create({
  page: { padding: 40, fontFamily: 'Helvetica', backgroundColor: '#FFFFFF' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1.5, borderBottomColor: '#A86B4E', paddingBottom: 10, marginBottom: 20 },
  logo: { height: 44, maxWidth: 150, objectFit: 'contain' },
  title: { fontSize: 20, fontWeight: 'bold', color: '#2A1F22' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 0.6, borderBottomColor: '#E7DED6' },
  label: { fontSize: 9, color: '#7B706A', textTransform: 'uppercase', letterSpacing: 0.6 },
  value: { fontSize: 11, color: '#3A302F' },
  total: { marginTop: 18, padding: 12, backgroundColor: '#FBF1EA', borderRadius: 6, flexDirection: 'row', justifyContent: 'space-between' },
  foot: { position: 'absolute', bottom: 30, left: 40, right: 40, textAlign: 'center', fontSize: 8, color: '#7B706A' }
});

export const ReceiptPDF: React.FC<{ clinicName: string; logoUrl: string; payment: Payment; folio: string; balance?: number }> = ({ clinicName, logoUrl, payment, folio, balance }) => {
  const money = (n: number) => `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN`;
  return (
    <Document title={`Recibo ${folio}`} author={clinicName}>
      <Page size="A5" style={s.page}>
        <View style={s.head}>
          {logoUrl ? <Image style={s.logo} src={logoUrl} /> : <Text style={s.title}>{clinicName}</Text>}
          <View><Text style={s.label}>Recibo de pago</Text><Text style={s.value}>{folio}</Text></View>
        </View>
        <View style={s.row}><Text style={s.label}>Recibimos de</Text><Text style={s.value}>{payment.clientName}</Text></View>
        <View style={s.row}><Text style={s.label}>Concepto</Text><Text style={s.value}>{payment.concept}</Text></View>
        <View style={s.row}><Text style={s.label}>Fecha</Text><Text style={s.value}>{new Date(`${payment.date}T12:00`).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' })}</Text></View>
        <View style={s.row}><Text style={s.label}>Forma de pago</Text><Text style={s.value}>{payment.method}</Text></View>
        <View style={s.total}><Text style={{ fontSize: 12, fontWeight: 'bold', color: '#2A1F22' }}>Monto recibido</Text><Text style={{ fontSize: 14, fontWeight: 'bold', color: '#A86B4E' }}>{money(payment.amount)}</Text></View>
        {typeof balance === 'number' && balance > 0 ? <Text style={{ marginTop: 10, fontSize: 10, color: '#C53030' }}>{`Saldo pendiente: ${money(balance)}`}</Text> : null}
        <Text style={s.foot}>{`${clinicName} · Gracias por tu confianza`}</Text>
      </Page>
    </Document>
  );
};
