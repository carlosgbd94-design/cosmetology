import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { Prescription } from './types';
import { getLayerOrder, parseStringList } from './cosmetologyLogic';

// Rutina visual para la clienta: AM y PM en orden, con foto/ficha de cada producto y su indicación.
// Es el documento que se comparte por WhatsApp (no es la ficha clínica).
const styles = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 50, paddingHorizontal: 36, backgroundColor: '#FFFFFF', fontFamily: 'Helvetica' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1.5, borderBottomColor: '#A86B4E', paddingBottom: 10, marginBottom: 14 },
  logo: { height: 42, maxWidth: 150, objectFit: 'contain' },
  clinic: { fontSize: 13, fontWeight: 'bold', color: '#2A1F22' },
  title: { fontSize: 18, fontWeight: 'bold', color: '#2A1F22', marginBottom: 2 },
  sub: { fontSize: 9, color: '#7B706A', marginBottom: 12 },
  blockTitle: { fontSize: 12, fontWeight: 'bold', color: '#FFFFFF', backgroundColor: '#A86B4E', paddingVertical: 5, paddingHorizontal: 10, borderRadius: 4, marginBottom: 8, marginTop: 6 },
  blockTitlePm: { backgroundColor: '#5B3A33' },
  step: { flexDirection: 'row', marginBottom: 8, padding: 8, borderWidth: 0.8, borderColor: '#E7DED6', borderRadius: 6 },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FBF1EA', color: '#A86B4E', fontSize: 11, fontWeight: 'bold', textAlign: 'center', paddingTop: 5, marginRight: 9 },
  phase: { fontSize: 7.5, color: '#A86B4E', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 0.6 },
  prod: { fontSize: 11, fontWeight: 'bold', color: '#2A1F22', marginTop: 1 },
  brand: { fontSize: 8, color: '#7B706A' },
  how: { fontSize: 8.5, color: '#3A302F', marginTop: 3 },
  freq: { fontSize: 8, color: '#5B514C', marginTop: 1 },
  note: { marginTop: 10, padding: 9, backgroundColor: '#FAF6F2', borderRadius: 5, fontSize: 8.5, color: '#3A302F' },
  footer: { position: 'absolute', bottom: 22, left: 36, right: 36, borderTopWidth: 0.8, borderTopColor: '#E7DED6', paddingTop: 5, fontSize: 7.5, color: '#7B706A', textAlign: 'center' }
});

interface Props {
  clinicName: string;
  logoUrl: string;
  patientName: string;
  dateLabel: string;
  prescriptions: Prescription[];
  notes?: string;
  photos?: Record<string, string>;
}

export const RoutinePDF: React.FC<Props> = ({ clinicName, logoUrl, patientName, dateLabel, prescriptions, notes, photos = {} }) => {
  const sorted = [...prescriptions].sort((a, b) =>
    getLayerOrder(a.stepName || a.customProductName || '') - getLayerOrder(b.stepName || b.customProductName || ''));
  const am = sorted.filter(p => p.timeOfDay === 'Dia' || p.timeOfDay === 'Dia y Noche');
  const pm = sorted.filter(p => p.timeOfDay === 'Noche' || p.timeOfDay === 'Dia y Noche');

  const renderStep = (p: Prescription, i: number) => {
    const name = p.customProductName || p.productDetails?.name || 'Producto';
    const brand = p.customBrand || p.productDetails?.brandLine || '';
    const actives = p.customActiveIngredients || parseStringList(p.productDetails?.activeIngredients).join(', ');
    return (
      <View key={`${p.id}-${i}`} style={styles.step} wrap={false}>
        <Text style={styles.num}>{String(i + 1)}</Text>
        {p.productId && photos[p.productId] ? <Image src={photos[p.productId]} style={{ width: 40, height: 40, borderRadius: 4, marginRight: 9, objectFit: 'cover' }} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.phase}>{p.stepName || 'Paso'}</Text>
          <Text style={styles.prod}>{name}</Text>
          {brand ? <Text style={styles.brand}>{brand}{actives ? ` · ${actives}` : ''}</Text> : null}
          {p.dosageInstructions ? <Text style={styles.how}>{p.dosageInstructions}</Text> : null}
          {p.applicationFrequency ? <Text style={styles.freq}>{p.applicationFrequency}</Text> : null}
        </View>
      </View>
    );
  };

  return (
    <Document title={`Rutina de ${patientName}`} author={clinicName}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header} fixed>
          {logoUrl ? <Image style={styles.logo} src={logoUrl} /> : <Text style={styles.clinic}>{clinicName}</Text>}
          <Text style={{ fontSize: 8, color: '#7B706A' }}>{dateLabel}</Text>
        </View>
        <Text style={styles.title}>{`Tu rutina de cuidado, ${patientName}`}</Text>
        <Text style={styles.sub}>Sigue los pasos en orden. Espera 1–2 minutos entre productos si tu cosmetóloga lo indicó.</Text>

        {am.length > 0 && (<View><Text style={styles.blockTitle}>☀  Rutina de día (AM)</Text>{am.map(renderStep)}</View>)}
        {pm.length > 0 && (<View><Text style={[styles.blockTitle, styles.blockTitlePm]}>☾  Rutina de noche (PM)</Text>{pm.map(renderStep)}</View>)}
        {am.length === 0 && pm.length === 0 && <Text style={styles.sub}>Aún no hay productos en la rutina.</Text>}

        {notes ? <Text style={styles.note}>{notes}</Text> : null}
        <Text style={styles.footer} fixed>{clinicName} · Esta rutina es personalizada; no la compartas ni la modifiques sin consultar.</Text>
      </Page>
    </Document>
  );
};
