// Invented interviews, so people can explore before adding their own material. The sample opens in the language of the page.
import { lang } from './i18n.js';
const T = [
  ['Interview 1 (sample)', { Site: 'North', Age: '34', Role: 'Patient' }, `Interviewer: How do you usually get to the clinic?
Participant: By bus, and it takes two buses. If I miss the first one I am late for everything. It costs me almost a full day of work.
Interviewer: What happens at work when you take the day?
Participant: They don't pay me for it. So I have to choose between seeing the doctor and paying rent. That is the honest truth.
Interviewer: Is there anyone who helps you?
Participant: My sister watches the kids. Without her I would have given up a long time ago.
Interviewer: And the staff?
Participant: The nurse, Ana, remembers my name. She calls me the day before. It sounds small, but it makes me want to come back.`],
  ['Interview 2 (sample)', { Site: 'North', Age: '61', Role: 'Patient' }, `Interviewer: Tell me about your last visit.
Participant: I waited three hours. Nobody told me why. I could see people going in before me.
Interviewer: How did that feel?
Participant: Like I did not matter. I nearly walked out.
Interviewer: What about the cost of the visit?
Participant: The visit is free, but the medicine is not. Last month I took half a pill each day to make it last.
Interviewer: Did you tell the doctor?
Participant: No. I was embarrassed. He was in a hurry and I did not want to waste his time.`],
  ['Interview 3 (sample)', { Site: 'South', Age: '47', Role: 'Caregiver' }, `Interviewer: You come with your mother, is that right?
Participant: Yes, every two weeks. I drive her, so getting here is easy for us. I know it is not easy for others.
Interviewer: How do the staff treat you both?
Participant: Very well. They explain things twice if we ask. The nurse wrote the doses on a card for my mother.
Interviewer: What would you change?
Participant: The waiting. We waited two hours last time, and she gets tired. If they sent a message when they were running late, we could wait at home.`],
  ['Interview 4 (sample)', { Site: 'South', Age: '29', Role: 'Patient' }, `Interviewer: What made you start coming here?
Participant: A friend told me about the evening hours. I can come after work, so I don't lose pay.
Interviewer: Has anything made it hard to keep coming?
Participant: The medicine cost, at first. Then the social worker helped me apply for the discount program. She sat with me and filled in the forms.
Interviewer: How do you feel about the clinic now?
Participant: I trust them. They ask how I am doing, not only about my test results.`],
];
const TAGS = ['Barriers / Travel', 'Barriers / Cost', 'Barriers / Waiting', 'Barriers / Lost pay', 'Support / Family', 'Support / Staff', 'Feelings / Not valued', 'Feelings / Trust'];
const Q = [
  [0, 'By bus, and it takes two buses. If I miss the first one I am late for everything.', ['Travel']], [0, 'It costs me almost a full day of work.', ['Travel', 'Lost pay']], [0, 'So I have to choose between seeing the doctor and paying rent.', ['Lost pay', 'Cost'], 1], [0, 'My sister watches the kids. Without her I would have given up a long time ago.', ['Family']], [0, 'She calls me the day before. It sounds small, but it makes me want to come back.', ['Staff', 'Trust'], 1],
  [1, 'I waited three hours. Nobody told me why.', ['Waiting']], [1, 'Like I did not matter. I nearly walked out.', ['Not valued', 'Waiting'], 1], [1, 'Last month I took half a pill each day to make it last.', ['Cost'], 1], [1, 'He was in a hurry and I did not want to waste his time.', ['Not valued']],
  [2, 'They explain things twice if we ask. The nurse wrote the doses on a card for my mother.', ['Staff']], [2, 'We waited two hours last time, and she gets tired.', ['Waiting']],
  [3, "I can come after work, so I don't lose pay.", ['Lost pay']], [3, 'Then the social worker helped me apply for the discount program. She sat with me and filled in the forms.', ['Staff', 'Cost'], 1], [3, 'I trust them. They ask how I am doing, not only about my test results.', ['Trust', 'Staff']],
];
const ES_T = [
  ['Entrevista 1 (ejemplo)', { Lugar: 'Norte', Edad: '34', Rol: 'Paciente' }, `Entrevistadora: ¿Cómo llega normalmente a la clínica?
Participante: En autobús, y tengo que tomar dos. Si pierdo el primero, llego tarde a todo. Me cuesta casi un día completo de trabajo.
Entrevistadora: ¿Qué pasa en el trabajo cuando toma el día?
Participante: No me lo pagan. Así que tengo que escoger entre ver al médico y pagar la renta. Esa es la pura verdad.
Entrevistadora: ¿Hay alguien que le ayude?
Participante: Mi hermana cuida a los niños. Sin ella me habría rendido hace mucho tiempo.
Entrevistadora: ¿Y el personal?
Participante: La enfermera, Ana, recuerda mi nombre. Me llama el día antes. Parece poca cosa, pero me dan ganas de volver.`],
  ['Entrevista 2 (ejemplo)', { Lugar: 'Norte', Edad: '61', Rol: 'Paciente' }, `Entrevistadora: Cuénteme de su última visita.
Participante: Esperé tres horas. Nadie me dijo por qué. Veía a otras personas entrar antes que yo.
Entrevistadora: ¿Cómo se sintió?
Participante: Como si yo no importara. Estuve a punto de irme.
Entrevistadora: ¿Y el costo de la visita?
Participante: La visita es gratis, pero la medicina no. El mes pasado tomé media pastilla al día para que me durara.
Entrevistadora: ¿Se lo dijo al médico?
Participante: No. Me dio vergüenza. Él tenía prisa y yo no quería hacerle perder el tiempo.`],
  ['Entrevista 3 (ejemplo)', { Lugar: 'Sur', Edad: '47', Rol: 'Familiar' }, `Entrevistadora: Usted viene con su mamá, ¿verdad?
Participante: Sí, cada dos semanas. Yo la traigo en carro, así que llegar es fácil para nosotras. Sé que no es fácil para otras personas.
Entrevistadora: ¿Cómo las trata el personal?
Participante: Muy bien. Explican las cosas dos veces si preguntamos. La enfermera le escribió las dosis a mi mamá en una tarjeta.
Entrevistadora: ¿Qué cambiaría?
Participante: La espera. La última vez esperamos dos horas, y ella se cansa. Si mandaran un mensaje cuando van atrasados, podríamos esperar en casa.`],
  ['Entrevista 4 (ejemplo)', { Lugar: 'Sur', Edad: '29', Rol: 'Paciente' }, `Entrevistadora: ¿Qué hizo que empezara a venir aquí?
Participante: Una amistad me habló del horario de la tarde. Puedo venir después del trabajo, así que no pierdo paga.
Entrevistadora: ¿Algo le ha hecho difícil seguir viniendo?
Participante: El costo de la medicina, al principio. Después la trabajadora social me ayudó a solicitar el programa de descuentos. Se sentó conmigo y llenó los formularios.
Entrevistadora: ¿Cómo se siente ahora con la clínica?
Participante: Confío en ellos. Me preguntan cómo estoy, no solo por los resultados de mis pruebas.`],
];
const ES_TAGS = ['Barreras / Transporte', 'Barreras / Costo', 'Barreras / Espera', 'Barreras / Paga perdida', 'Apoyo / Familia', 'Apoyo / Personal', 'Sentimientos / Poco valor', 'Sentimientos / Confianza'];
const ES_Q = [
  [0, 'En autobús, y tengo que tomar dos. Si pierdo el primero, llego tarde a todo.', ['Transporte']], [0, 'Me cuesta casi un día completo de trabajo.', ['Transporte', 'Paga perdida']], [0, 'Así que tengo que escoger entre ver al médico y pagar la renta.', ['Paga perdida', 'Costo'], 1], [0, 'Mi hermana cuida a los niños. Sin ella me habría rendido hace mucho tiempo.', ['Familia']], [0, 'Me llama el día antes. Parece poca cosa, pero me dan ganas de volver.', ['Personal', 'Confianza'], 1],
  [1, 'Esperé tres horas. Nadie me dijo por qué.', ['Espera']], [1, 'Como si yo no importara. Estuve a punto de irme.', ['Poco valor', 'Espera'], 1], [1, 'El mes pasado tomé media pastilla al día para que me durara.', ['Costo'], 1], [1, 'Él tenía prisa y yo no quería hacerle perder el tiempo.', ['Poco valor']],
  [2, 'Explican las cosas dos veces si preguntamos. La enfermera le escribió las dosis a mi mamá en una tarjeta.', ['Personal']], [2, 'La última vez esperamos dos horas, y ella se cansa.', ['Espera']],
  [3, 'Puedo venir después del trabajo, así que no pierdo paga.', ['Paga perdida']], [3, 'Después la trabajadora social me ayudó a solicitar el programa de descuentos. Se sentó conmigo y llenó los formularios.', ['Personal', 'Costo'], 1], [3, 'Confío en ellos. Me preguntan cómo estoy, no solo por los resultados de mis pruebas.', ['Confianza', 'Personal']],
];
const SAMPLES = {
  en: { name: 'Clinic interviews (sample)', docs: T, tags: TAGS, quotes: Q, define: ['Barriers / Cost', 'Money spent on care or medicine. Lost wages go under Lost pay.'] },
  es: { name: 'Entrevistas en la clínica (ejemplo)', docs: ES_T, tags: ES_TAGS, quotes: ES_Q, define: ['Barreras / Costo', 'Dinero gastado en atención o medicinas. El salario perdido va en Paga perdida.'] },
};
export async function makeSample(store) {
  const { name: title, docs, tags: list, quotes, define } = SAMPLES[lang]; await store.create(title, null); const ds = [];
  for (const [name, attrs, text] of docs) ds.push(await store.addDoc({ name, kind: 'text', text, attrs }));
  store.edit(p => { for (const t of list) store.makeTag(t); store.findTag(define[0]).definition = define[1];
    for (const [i, s, tags, star] of quotes) { const start = docs[i][2].indexOf(s); if (start < 0) throw new Error('Sample text mismatch: ' + s); p.quotes.push({ id: crypto.randomUUID(), docId: ds[i].id, type: 'text', start, end: start + s.length, text: s, tags: tags.map(t => p.tags.find(x => x.name === t).id), comment: '', star: !!star, coder: store.me, created: new Date().toISOString() }); } }, { undo: false });
  await store.flush(); await store.remember();
}
