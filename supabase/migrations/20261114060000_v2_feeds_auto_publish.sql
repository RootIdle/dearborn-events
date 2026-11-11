-- Until the console's review queue ships, the automatic feeds keep publishing as they do today, so the 1.0.2 app
-- keeps getting new events. Hand-entered sources (the magazine seed, admin) are unaffected: the seed sets its own
-- review status, and admin events always publish. Turn review back on per feed from the console later.
update sources set auto_publish = true where kind in ('ical', 'tribe', 'holidays', 'thf', 'band', 'walks');
