// Invented interviews, so people can explore before adding their own material.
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
export async function makeSample(store) {
  await store.create('Clinic interviews (sample)', null); const ds = [];
  for (const [name, attrs, text] of T) ds.push(await store.addDoc({ name, kind: 'text', text, attrs }));
  store.edit(p => { for (const t of TAGS) store.makeTag(t); store.findTag('Barriers / Cost').definition = 'Money spent on care or medicine. Lost wages go under Lost pay.';
    for (const [i, s, tags, star] of Q) { const start = T[i][2].indexOf(s); if (start < 0) throw new Error('Sample text mismatch: ' + s); p.quotes.push({ id: crypto.randomUUID(), docId: ds[i].id, type: 'text', start, end: start + s.length, text: s, tags: tags.map(t => p.tags.find(x => x.name === t).id), comment: '', star: !!star, coder: store.me, created: new Date().toISOString() }); } }, { undo: false });
  await store.flush(); await store.remember();
}
