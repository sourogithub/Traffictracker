const mongoose = require('mongoose');
const { Location } = require('./models/User');

async function dropLocationIndexes() {
    try {
        await mongoose.connect('mongodb://localhost:27017/loginApp', {
            useNewUrlParser: true,
            useUnifiedTopology: true
        });
        
        // Drop the problematic index
        await Location.collection.dropIndex('mobile_1');
        
        console.log('Successfully dropped the unique index on mobile field');
        
        // Create new index
        await Location.collection.createIndex(
            { mobile: 1, 'location.timestamp': -1 },
            { background: true }
        );
        
        console.log('Successfully created new compound index');
        
    } catch (error) {
        if (error.code === 27) {
            console.log('Index does not exist, skipping drop');
        } else {
            console.error('Error:', error);
        }
    } finally {
        await mongoose.disconnect();
    }
}

dropLocationIndexes().then(() => {
    console.log('Index update complete');
    process.exit(0);
}).catch(err => {
    console.error('Failed to update indexes:', err);
    process.exit(1);
}); 