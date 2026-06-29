const example = {
  transcript: "Agent: Thank you for calling LOMK. How can I help you today?\nClient: Hi, my name is <mark data-field=\"Client Name\">John Doe</mark> and I am calling about my <mark data-field=\"Case Type\">H1B visa</mark> application.",
  fields: ["N/A", "Inbound", "..."]
};
console.log(JSON.stringify(example, null, 2));
